import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { AREAS, areaOf, estimateScore } from '@/lib/areas';
import { createAttempt, finishAttempt } from './attempts';

/** Tempo sugerido: ~3,5 min por questão (o ENEM dá 5h30 para 90 questões, ≈ 3,7 min). */
export const suggestedMinutes = (n: number) => Math.max(10, Math.round(n * 3.5));

async function load(id: string) {
  const s = await prisma.simulado.findUnique({
    where: { id },
    include: { questions: { orderBy: { position: 'asc' }, include: { question: { include: { options: { orderBy: { position: 'asc' } }, subject: { select: { name: true } } } } } } },
  });
  if (!s) throw notFound('Simulado');
  if (s.status !== 'READY') throw new ApiError(409, 'O simulado ainda não ficou pronto.');
  return { s, items: s.questions.filter((q) => !q.question.deletedAt && q.question.kind === 'OBJECTIVE') };
}

/** Prova sem gabarito (nada que entregue a resposta vai para o navegador). */
export async function getProva(id: string) {
  const { s, items } = await load(id);
  return {
    id: s.id, title: s.title, minutes: suggestedMinutes(items.length),
    items: items.map((q, i) => ({ n: i + 1, id: q.question.id, subject: q.question.subject?.name ?? null, statementHtml: q.question.statementHtml, options: q.question.options.map((o) => ({ label: o.label, text: o.text })) })),
  };
}

/** Corrige a prova: grava uma tentativa por questão (em branco conta como erro) e devolve o resultado por área. */
export async function gradeProva(id: string, answers: Record<string, string | null>, elapsedMs: number) {
  const { items } = await load(id);
  if (!items.length) throw new ApiError(422, 'Este simulado não tem questões objetivas.');
  const each = Math.max(1000, Math.round(elapsedMs / items.length));
  const rows: { n: number; id: string; title: string; subject: string | null; area: ReturnType<typeof areaOf>; picked: string | null; correct: string | null; ok: boolean; justification: string }[] = [];
  for (const [i, it] of items.entries()) {
    const q = it.question;
    const picked = (answers[q.id] ?? '').toUpperCase() || null;
    const a = await createAttempt(q.id);
    await finishAttempt(a.id, picked ? { selectedOption: picked } : { outcome: 'UNSOLVED' });
    await prisma.attempt.update({ where: { id: a.id }, data: { elapsedMs: each } });
    rows.push({ n: i + 1, id: q.id, title: q.title, subject: q.subject?.name ?? null, area: areaOf(q.subject?.name), picked, correct: q.correctOption, ok: !!picked && picked === q.correctOption, justification: q.justification });
  }
  const total = rows.length;
  const hits = rows.filter((r) => r.ok).length;
  const byArea = AREAS.map((area) => {
    const l = rows.filter((r) => r.area === area);
    const c = l.filter((r) => r.ok).length;
    return { area, total: l.length, correct: c, blank: l.filter((r) => !r.picked).length, score: l.length ? estimateScore(c, l.length) : null };
  }).filter((a) => a.total > 0);
  return { total, hits, blank: rows.filter((r) => !r.picked).length, elapsedMs, score: estimateScore(hits, total), byArea, rows };
}
