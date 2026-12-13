import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { outcomeToCorrect } from '@/lib/constants';
import type { z } from 'zod';
import type { attemptFinishSchema, attemptPatchSchema } from '../schemas';

/** Tempo decorrido real: acumulado + trecho em andamento. */
export function liveElapsed(a: { elapsedMs: number; runningSince: Date | null }, now = Date.now()) {
  return a.elapsedMs + (a.runningSince ? Math.max(0, now - a.runningSince.getTime()) : 0);
}

export function serializeAttempt<T extends { elapsedMs: number; runningSince: Date | null }>(a: T) {
  return { ...a, serverNow: Date.now() };
}

/** Se o cronômetro está rodando mas o navegador parou de enviar batimentos (aba fechada, computador suspenso),
 *  pausa no último batimento conhecido em vez de contar o tempo em que o usuário esteve ausente. */
export const STALE_BEAT_MS = 150_000;

export async function getAttempt(id: string) {
  let a = await prisma.attempt.findUnique({ where: { id }, include: { question: { select: { id: true, deletedAt: true } } } });
  if (!a || a.question.deletedAt) throw notFound('Tentativa');
  if (a.runningSince && a.status === 'IN_PROGRESS') {
    const beat = a.lastBeatAt ?? a.runningSince;
    if (Date.now() - beat.getTime() > STALE_BEAT_MS) {
      const stopped = await stopTimer(id, a.runningSince, a.elapsedMs, beat);
      a = { ...a, ...stopped };
    }
  }
  return a;
}

export async function createAttempt(questionId: string) {
  const q = await prisma.question.findFirst({ where: { id: questionId, deletedAt: null } });
  if (!q) throw notFound('Questão');
  // Retenta em caso de corrida no número sequencial (índice único questionId+number).
  for (let i = 0; i < 3; i++) {
    try {
      const last = await prisma.attempt.aggregate({ where: { questionId }, _max: { number: true } });
      const a = await prisma.attempt.create({ data: { questionId, number: (last._max.number ?? 0) + 1 } });
      return serializeAttempt(a);
    } catch (e: unknown) {
      if ((e as { code?: string }).code !== 'P2002' || i === 2) throw e;
    }
  }
  throw new ApiError(500, 'Não foi possível criar a tentativa.');
}

export async function timerAction(id: string, action: 'start' | 'pause' | 'beat') {
  const a = await getAttempt(id);
  if (a.status === 'FINISHED') throw new ApiError(409, 'Esta tentativa já foi finalizada.');
  const now = new Date();
  if (action === 'beat') {
    if (!a.runningSince) return serializeAttempt(a);
    return serializeAttempt(await prisma.attempt.update({ where: { id }, data: { lastBeatAt: now } }));
  }
  if (action === 'start') {
    if (a.runningSince) return serializeAttempt(await prisma.attempt.update({ where: { id }, data: { lastBeatAt: now } })); // idempotente: não cria segmento duplicado
    const [u] = await prisma.$transaction([
      prisma.attempt.update({ where: { id }, data: { runningSince: now, lastBeatAt: now } }),
      prisma.timerSegment.create({ data: { attemptId: id, startedAt: now } }),
    ]);
    return serializeAttempt(u);
  }
  if (!a.runningSince) return serializeAttempt(a);
  return serializeAttempt(await stopTimer(id, a.runningSince, a.elapsedMs, now));
}

async function stopTimer(id: string, since: Date, elapsedMs: number, now: Date) {
  const add = Math.max(0, now.getTime() - since.getTime());
  const open = await prisma.timerSegment.findFirst({ where: { attemptId: id, endedAt: null }, orderBy: { startedAt: 'desc' } });
  const [u] = await prisma.$transaction([
    prisma.attempt.update({ where: { id }, data: { elapsedMs: elapsedMs + add, runningSince: null, lastBeatAt: null } }),
    ...(open ? [prisma.timerSegment.update({ where: { id: open.id }, data: { endedAt: now } })] : []),
  ]);
  return u;
}

export async function patchAttempt(id: string, p: z.infer<typeof attemptPatchSchema>) {
  await getAttempt(id);
  const a = await prisma.attempt.update({
    where: { id },
    data: {
      ...(p.solutionHtml !== undefined ? { solutionHtml: p.solutionHtml } : {}),
      ...(p.selectedOption !== undefined ? { selectedOption: p.selectedOption ? p.selectedOption.toUpperCase() : null } : {}),
      ...(p.solveMode !== undefined ? { solveMode: p.solveMode } : {}),
      ...(p.difficultyNotes !== undefined ? { difficultyNotes: p.difficultyNotes } : {}),
      ...(p.errorNote !== undefined ? { errorNote: p.errorNote } : {}),
      ...(p.errorReason !== undefined ? { errorReason: p.errorReason } : {}),
      ...(p.outcome !== undefined ? { outcome: p.outcome, isCorrect: outcomeToCorrect(p.outcome) } : {}),
    },
  });
  return serializeAttempt(a);
}

export async function finishAttempt(id: string, p: z.infer<typeof attemptFinishSchema>) {
  const a = await getAttempt(id);
  if (a.status === 'FINISHED') throw new ApiError(409, 'Esta tentativa já foi finalizada.');
  const now = new Date();
  let elapsed = a.elapsedMs;
  if (a.runningSince) {
    const stopped = await stopTimer(id, a.runningSince, a.elapsedMs, now);
    elapsed = stopped.elapsedMs;
  }
  const q = await prisma.question.findUnique({ where: { id: a.questionId } });
  const selected = p.selectedOption !== undefined ? (p.selectedOption ? p.selectedOption.toUpperCase() : null) : a.selectedOption;
  // Sem resultado informado: deduz do gabarito quando possível; senão é apenas estudo (sem acerto/erro).
  let outcome = p.outcome ?? null;
  if (!outcome && q?.kind === 'OBJECTIVE' && q.correctOption && selected) outcome = selected === q.correctOption ? 'CORRECT' : 'WRONG';
  const isCorrect = outcomeToCorrect(outcome);
  const keepReason = isCorrect === false;
  const u = await prisma.attempt.update({
    where: { id },
    data: {
      status: 'FINISHED',
      finishedAt: now,
      elapsedMs: elapsed,
      runningSince: null,
      selectedOption: selected,
      outcome,
      isCorrect,
      errorReason: keepReason ? (p.errorReason ?? a.errorReason) : null,
      errorNote: keepReason ? (p.errorNote ?? a.errorNote) : p.errorNote ?? a.errorNote,
      difficultyNotes: p.difficultyNotes ?? a.difficultyNotes,
      ...(p.solutionHtml !== undefined ? { solutionHtml: p.solutionHtml } : {}),
      ...(p.solveMode !== undefined ? { solveMode: p.solveMode } : {}),
    },
  });
  return serializeAttempt(u);
}

export async function deleteAttempt(id: string) {
  await getAttempt(id);
  await prisma.attempt.delete({ where: { id } });
}
