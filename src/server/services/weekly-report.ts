import { prisma } from '../db';
import { ApiError } from '../http';
import { addDays, formatBR } from '@/lib/dates';
import { ERROR_REASONS } from '@/lib/constants';
import { runClaude, type AiEffort, type AiModel } from '../ai/claude';
import { WEEKLY_REPORT_SYSTEM } from '../ai/prompts';
import { effectiveStatus } from './reviews';
import { lastCompletedWeek, weekBounds } from './simulados';

const top = <T,>(m: Map<string, T>, score: (v: T) => number, n: number) => [...m.entries()].sort((a, b) => score(b[1]) - score(a[1])).slice(0, n);

/** Números reais da semana (dom–sáb) que alimentam o relatório. */
export async function collectWeek(start: string, end: string, today: string) {
  const from = new Date(`${start}T00:00:00`);
  const to = new Date(`${addDays(end, 1)}T00:00:00`);
  const [attempts, lessons, reviews, essays, sims] = await Promise.all([
    prisma.attempt.findMany({ where: { status: 'FINISHED', finishedAt: { gte: from, lt: to }, question: { deletedAt: null } }, select: { isCorrect: true, errorReason: true, elapsedMs: true, question: { select: { subject: { select: { name: true } }, topic: { select: { name: true } } } } } }),
    prisma.lesson.findMany({ where: { deletedAt: null, studiedOn: { gte: start, lte: end } }, select: { title: true, studyMinutes: true, subject: { select: { name: true } } } }),
    prisma.review.findMany({ where: { lesson: { deletedAt: null } }, select: { status: true, scheduledDate: true, completedOn: true } }),
    prisma.essay.findMany({ where: { deletedAt: null, writtenOn: { gte: start, lte: end } }, select: { title: true, totalScore: true, c1: true, c2: true, c3: true, c4: true, c5: true } }),
    prisma.simulado.findMany({ where: { weekStart: start, scope: 'WEEK', status: 'READY' }, select: { title: true, questions: { select: { question: { select: { attempts: { where: { status: 'FINISHED' }, orderBy: { number: 'desc' }, take: 1, select: { isCorrect: true } } } } } } } }),
  ]);
  const bySubj = new Map<string, { n: number; hit: number }>();
  const byTopic = new Map<string, { miss: number; subject: string }>();
  const byReason = new Map<string, number>();
  for (const a of attempts) {
    if (a.isCorrect === null) continue;
    const sn = a.question.subject?.name ?? 'Sem matéria';
    const s = bySubj.get(sn) ?? { n: 0, hit: 0 };
    s.n++; if (a.isCorrect) s.hit++; bySubj.set(sn, s);
    if (!a.isCorrect) {
      if (a.question.topic) { const k = a.question.topic.name; const t = byTopic.get(k) ?? { miss: 0, subject: sn }; t.miss++; byTopic.set(k, t); }
      if (a.errorReason) byReason.set(a.errorReason, (byReason.get(a.errorReason) ?? 0) + 1);
    }
  }
  const graded = attempts.filter((a) => a.isCorrect !== null);
  const rv = reviews.map((r) => ({ ...r, eff: effectiveStatus({ status: r.status, scheduledDate: r.scheduledDate }, today) }));
  const lessonsBySubject = new Map<string, number>();
  for (const l of lessons) lessonsBySubject.set(l.subject?.name ?? 'Sem matéria', (lessonsBySubject.get(l.subject?.name ?? 'Sem matéria') ?? 0) + 1);
  return {
    periodo: `${formatBR(start)} a ${formatBR(end)}`,
    questoes: { resolvidas: graded.length, acertos: graded.filter((a) => a.isCorrect).length, taxaAcerto: graded.length ? Math.round((100 * graded.filter((a) => a.isCorrect).length) / graded.length) : null, minutosResolvendo: Math.round(attempts.reduce((s, a) => s + a.elapsedMs, 0) / 60000) },
    porMateria: [...bySubj.entries()].map(([materia, v]) => ({ materia, resolvidas: v.n, acertos: v.hit, taxa: Math.round((100 * v.hit) / v.n) })),
    assuntosComMaisErros: top(byTopic, (v) => v.miss, 6).map(([assunto, v]) => ({ assunto, materia: v.subject, erros: v.miss })),
    motivosDosErros: [...byReason.entries()].map(([k, n]) => ({ motivo: ERROR_REASONS.find((r) => r.value === k)?.label ?? k, erros: n })).sort((a, b) => b.erros - a.erros),
    aulas: { total: lessons.length, minutos: lessons.reduce((s, l) => s + (l.studyMinutes ?? 0), 0), porMateria: [...lessonsBySubject.entries()].map(([materia, n]) => ({ materia, aulas: n })) },
    revisoes: { concluidasNaSemana: rv.filter((r) => r.completedOn && r.completedOn >= start && r.completedOn <= end).length, atrasadasAgora: rv.filter((r) => r.eff === 'OVERDUE').length },
    redacoes: essays.map((e) => ({ tema: e.title, nota: e.totalScore, competencias: e.totalScore === null ? null : [e.c1, e.c2, e.c3, e.c4, e.c5] })),
    simulados: sims.map((s) => { const l = s.questions.map((q) => q.question.attempts[0]?.isCorrect); return { titulo: s.title, respondidas: l.filter((x) => x != null).length, acertos: l.filter((x) => x === true).length, total: l.length }; }),
  };
}

export async function getReports() {
  return prisma.weeklyReport.findMany({ orderBy: { weekStart: 'desc' }, take: 30 });
}

/** Gera (ou refaz) o relatório da semana que contém `anyDay`. */
export async function generateReport(anyDay: string, today: string, model: AiModel = 'sonnet', effort: AiEffort = 'medium') {
  const { start, end } = weekBounds(anyDay);
  const data = await collectWeek(start, end, today);
  const empty = data.questoes.resolvidas === 0 && data.aulas.total === 0 && data.redacoes.length === 0;
  if (empty) throw new ApiError(422, 'Não há aulas, questões nem redações registradas nesta semana.');
  const prompt = `DADOS REAIS DA SEMANA (${data.periodo}):\n${JSON.stringify(data, null, 1)}`;
  const res = await runClaude({ prompt, system: WEEKLY_REPORT_SYSTEM, model, effort, timeoutMs: 240_000 });
  const body = res.text.trim();
  if (!body) throw new ApiError(502, 'O Claude não devolveu o relatório. Tente novamente.');
  return prisma.weeklyReport.upsert({ where: { weekStart: start }, create: { weekStart: start, body, model }, update: { body, model } });
}

/** Ao abrir o app: gera o relatório da semana que acabou, se houve atividade e ainda não existe. */
export async function ensureWeeklyReport(today: string) {
  const on = (await prisma.preference.findUnique({ where: { key: 'autoWeeklyReport' } }))?.value ?? '1';
  if (on !== '1') return { started: false };
  const w = lastCompletedWeek(today);
  if (await prisma.weeklyReport.findUnique({ where: { weekStart: w.start } })) return { started: false };
  try { await generateReport(w.start, today); return { started: true, weekStart: w.start }; } catch { return { started: false }; }
}
