import { z } from 'zod';
import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { addDays, formatBR, weekday } from '@/lib/dates';
import { stripHtml } from '@/lib/html';
import { richTextToHtml } from '@/lib/rich-text';
import { questionSchema } from '../schemas';
import { createQuestion } from './questions';
import { runClaude, structuredOf, type AiEffort, type AiModel } from '../ai/claude';
import { AUDIT_SCHEMA, AUDIT_SYSTEM, HARDEN_SYSTEM, SIMULADO_SCHEMA, SIMULADO_SYSTEM } from '../ai/prompts';
import { norm } from './common';

export const BATCH_SIZE = 6;
const MAX_CONTENT_CHARS = 50_000;
const LETTERS = ['A', 'B', 'C', 'D', 'E'];

/** Semana de domingo a sábado que contém `ymd`. */
export function weekBounds(ymd: string): { start: string; end: string } {
  const start = addDays(ymd, -weekday(ymd));
  return { start, end: addDays(start, 6) };
}

/** Última semana (dom–sáb) totalmente concluída em relação a `today`. */
export function lastCompletedWeek(today: string) {
  return weekBounds(addDays(weekBounds(today).start, -1));
}

/** Quantidade padrão de questões: 3 por aula, entre 6 e 30. */
export const defaultCount = (lessons: number) => Math.min(30, Math.max(6, lessons * 3));

// Execuções em andamento neste processo (um GENERATING que não está aqui ficou órfão).
const g = globalThis as unknown as { __simuladosRunning?: Set<string> };
const running = (g.__simuladosRunning ??= new Set<string>());

type LessonCtx = { n: number; id: string; title: string; subject: string; subjectId: string | null; topicId: string | null; subtopicId: string | null; body: string };

async function loadLessons(scope: 'WEEK' | 'ALL', start: string, end: string): Promise<LessonCtx[]> {
  const rows = await prisma.lesson.findMany({
    where: { deletedAt: null, ...(scope === 'WEEK' ? { studiedOn: { gte: start, lte: end } } : {}) },
    include: { subject: true, topic: true },
    orderBy: [{ studiedOn: 'asc' }, { createdAt: 'asc' }],
    take: 60,
  });
  const per = Math.max(600, Math.floor(MAX_CONTENT_CHARS / Math.max(rows.length, 1)));
  return rows.map((l, i) => {
    const parts = [stripHtml(l.summaryHtml), l.keyConceptsHtml ? `Conceitos-chave: ${stripHtml(l.keyConceptsHtml)}` : '', l.notesHtml ? `Anotações: ${stripHtml(l.notesHtml)}` : ''].filter(Boolean).join('\n');
    return { n: i + 1, id: l.id, title: l.title, subject: l.subject?.name ?? 'Geral', subjectId: l.subjectId, topicId: l.topicId, subtopicId: l.subtopicId, body: parts.slice(0, per) };
  });
}

export async function countWeekLessons(start: string, end: string) {
  return prisma.lesson.count({ where: { deletedAt: null, studiedOn: { gte: start, lte: end } } });
}

const aiQuestion = z.object({
  lesson: z.number().int(),
  context: z.string().trim().min(10),
  statement: z.string().trim().min(5),
  options: z.array(z.string().trim().min(1)).length(5),
  correct: z.string().trim().toUpperCase().regex(/^[A-E]$/),
  difficulty: z.string().default('MEDIUM'),
  justification: z.string().default(''),
});
type AiQuestion = z.infer<typeof aiQuestion>;

/** Sequência de gabaritos equilibrada e embaralhada de forma determinística. */
export function answerPlan(n: number, offset: number): string[] {
  return Array.from({ length: n }, (_, i) => LETTERS[(offset + i * 2) % 5]);
}

const LEVELS = ['MEDIUM', 'HARD', 'MEDIUM', 'EASY', 'HARD', 'MEDIUM'] as const;
type Slot = { lesson: number; letter: string; level: string };

function batchPrompt(lessons: LessonCtx[], title: string, targets: Slot[], previous: string[]) {
  const content = lessons.map((l) => `### Aula ${l.n} — ${l.subject}: ${l.title}\n${l.body || '(sem resumo escrito)'}`).join('\n\n');
  return [
    `Simulado: ${title}`,
    `CONTEÚDO ESTUDADO (resumos do aluno):\n${content}`,
    `Gere exatamente ${targets.length} questões, nesta ordem. Cada uma deve se basear na aula indicada, ter o gabarito e o nível indicados, e seguir TODAS as regras anti-dica:`,
    targets.map((t, i) => `${i + 1}. aula ${t.lesson} — alternativa correta: ${t.letter} — nível: ${t.level}`).join('\n'),
    previous.length ? `Enunciados já gerados (não repita o tema/situação):\n${previous.map((p) => `- ${p}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
}

const auditItem = z.object({ n: z.number().int(), solved: z.string().trim().toUpperCase(), ambiguous: z.boolean().default(false), hints: z.array(z.string()).default([]), leak: z.number().int().default(0) });
type Audit = z.infer<typeof auditItem>;

const questionBlock = (q: AiQuestion, i: number, extra = '') => `### Questão ${i + 1}${extra}\nTexto-base: ${q.context}\nEnunciado: ${q.statement}\n${q.options.map((o, j) => `${LETTERS[j]}) ${o}`).join('\n')}`;

/** Revisor independente: resolve sem ver o gabarito e aponta dicas. null = falhou (a questão segue sem auditoria). */
async function auditQuestions(qs: AiQuestion[], model: AiModel, effort: AiEffort): Promise<Map<number, Audit> | null> {
  if (!qs.length) return new Map();
  try {
    const prompt = `${qs.map((q, i) => questionBlock(q, i)).join('\n\n')}\n\nResponda com "audits": um item por questão (n = número da questão).`;
    const r = await runClaude({ prompt, system: AUDIT_SYSTEM, model, effort, schema: AUDIT_SCHEMA, timeoutMs: 600_000 });
    const raw = structuredOf<{ audits?: unknown[] }>(r).audits ?? [];
    const m = new Map<number, Audit>();
    for (const x of raw) { const p = auditItem.safeParse(x); if (p.success) m.set(p.data.n, p.data); }
    return m.size ? m : null;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 429 || e.status === 503)) throw e;
    return null;
  }
}

/** Reescreve as questões com dicas relevantes mantendo a mesma letra correta. */
async function hardenQuestions(items: { q: AiQuestion; a: Audit }[], model: AiModel, effort: AiEffort): Promise<(AiQuestion | null)[]> {
  try {
    const prompt = items.map(({ q, a }, i) => `${questionBlock(q, i, ` (aula ${q.lesson}, gabarito ${q.correct}, nível ${q.difficulty})`)}\nDicas encontradas:\n${a.hints.length ? a.hints.map((h) => `- ${h}`).join('\n') : '- (deixe a questão mais exigente)'}`).join('\n\n');
    const r = await runClaude({ prompt: `${prompt}\n\nDevolva ${items.length} questões reescritas, na mesma ordem.`, system: HARDEN_SYSTEM, model, effort, schema: SIMULADO_SCHEMA, timeoutMs: 900_000 });
    const raw = structuredOf<{ questions?: unknown[] }>(r).questions ?? [];
    return items.map(({ q }, i) => { const p = aiQuestion.safeParse(raw[i]); return p.success && p.data.correct === q.correct ? { ...p.data, lesson: q.lesson } : null; });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 429 || e.status === 503)) throw e;
    return items.map(() => null);
  }
}

/**
 * Gera um lote e o submete ao crivo: (1) um revisor resolve às cegas; se errar ou achar ambígua, a questão cai;
 * (2) se houver dicas relevantes, a questão é reescrita e revalidada; (3) as que caíram são geradas de novo uma vez.
 */
async function produce(slots: Slot[], ctx: { lessons: LessonCtx[]; title: string; previous: string[]; model: AiModel; effort: AiEffort }, round = 0): Promise<{ q: AiQuestion; slot: Slot }[]> {
  let generated: AiQuestion[] = [];
  let lastError = '';
  for (let attempt = 0; attempt < 2 && !generated.length; attempt++) {
    try {
      const r = await runClaude({ prompt: batchPrompt(ctx.lessons, ctx.title, slots, ctx.previous), system: SIMULADO_SYSTEM, model: ctx.model, effort: ctx.effort, schema: SIMULADO_SCHEMA, timeoutMs: 900_000 });
      const raw = structuredOf<{ questions?: unknown[] }>(r).questions ?? [];
      generated = raw.flatMap((x) => { const p = aiQuestion.safeParse(x); return p.success ? [p.data] : []; }).slice(0, slots.length);
      if (!generated.length) lastError = 'O Claude não devolveu questões válidas.';
    } catch (e) {
      lastError = (e as Error).message;
      if (e instanceof ApiError && (e.status === 401 || e.status === 429 || e.status === 503)) throw e;
    }
  }
  if (!generated.length) throw new ApiError(502, lastError || 'O Claude não devolveu questões válidas.');

  const audits = await auditQuestions(generated, ctx.model, ctx.effort);
  const kept: { q: AiQuestion; idx: number }[] = [];
  const toHarden: { q: AiQuestion; a: Audit; idx: number }[] = [];
  generated.forEach((q, idx) => {
    const a = audits?.get(idx + 1);
    if (!a) kept.push({ q, idx });
    else if (a.ambiguous || a.solved !== q.correct) return; // gabarito duvidoso: descarta
    else if (a.leak >= 2) toHarden.push({ q, a, idx });
    else kept.push({ q, idx });
  });
  if (toHarden.length) {
    const hard = await hardenQuestions(toHarden, ctx.model, ctx.effort);
    const cands = hard.map((h, i) => h ?? toHarden[i].q);
    const re = await auditQuestions(cands, ctx.model, ctx.effort);
    toHarden.forEach((t, i) => {
      const a = re?.get(i + 1);
      const useNew = hard[i] && a && !a.ambiguous && a.solved === t.q.correct;
      kept.push({ q: useNew ? hard[i]! : t.q, idx: t.idx });
    });
  }
  kept.sort((a, b) => a.idx - b.idx);
  const out = kept.map((k) => ({ q: k.q, slot: slots[k.idx] }));
  const missingSlots = slots.filter((_, i) => !kept.some((k) => k.idx === i));
  if (missingSlots.length && round < 1) {
    try { out.push(...(await produce(missingSlots, { ...ctx, previous: [...ctx.previous, ...out.map((o) => stripHtml(o.q.statement).slice(0, 90))] }, round + 1))); } catch (e) { if (e instanceof ApiError && [401, 429, 503].includes(e.status)) throw e; }
  }
  return out;
}

function difficultyOf(v: string): 'EASY' | 'MEDIUM' | 'HARD' {
  const u = v.toUpperCase();
  return u === 'EASY' || u === 'HARD' ? u : 'MEDIUM';
}

async function saveQuestion(simuladoId: string, position: number, q: AiQuestion, lessons: LessonCtx[], label: string, weekStart: string) {
  const l = lessons.find((x) => x.n === q.lesson) ?? lessons[(position - 1) % lessons.length];
  const html = richTextToHtml(`${q.context}\n\n${q.statement}`);
  const input = questionSchema.parse({
    title: `${label} · Q${position} — ${l.subject}`,
    subjectId: l.subjectId,
    topicId: l.topicId,
    subtopicId: l.subtopicId,
    source: 'Simulado gerado pelo Claude',
    institution: 'Estilo ENEM',
    year: Number(weekStart.slice(0, 4)),
    difficulty: difficultyOf(q.difficulty),
    kind: 'OBJECTIVE',
    statementHtml: html,
    options: q.options.map((text, i) => ({ label: LETTERS[i], text })),
    correctOption: q.correct,
    justification: q.justification ? richTextToHtml(q.justification) : '',
    tags: ['simulado', `simulado-${weekStart}`],
  });
  const created = await createQuestion(input);
  await prisma.simuladoQuestion.create({ data: { simuladoId, questionId: created.id, position } });
}

export type GenerateOpts = { model?: AiModel; effort?: AiEffort; count?: number; scope?: 'WEEK' | 'ALL'; weekStart?: string };

/** Cria o registro e dispara a geração em segundo plano. Devolve o simulado (status GENERATING). */
export async function startSimulado(today: string, o: GenerateOpts = {}) {
  const scope = o.scope ?? 'WEEK';
  const { start, end } = weekBounds(o.weekStart ?? today);
  const lessons = await loadLessons(scope, start, end);
  if (!lessons.length) {
    throw new ApiError(422, scope === 'WEEK' ? `Nenhuma aula registrada entre ${formatBR(start)} e ${formatBR(end)}. Registre aulas ou gere com todo o conteúdo.` : 'Você ainda não tem aulas registradas.');
  }
  const total = Math.min(45, Math.max(3, o.count ?? defaultCount(lessons.length)));
  const model = o.model ?? 'sonnet';
  const effort = o.effort ?? 'high';
  const title = scope === 'WEEK' ? `Simulado da semana ${formatBR(start)} a ${formatBR(end)}` : `Simulado geral (${formatBR(today)})`;
  const sim = await prisma.simulado.create({ data: { weekStart: start, weekEnd: end, scope, title, model, effort, total, lessonCount: lessons.length } });
  running.add(sim.id);
  void generate(sim.id, lessons, title, start, total, model, effort).finally(() => running.delete(sim.id));
  return sim;
}

async function generate(id: string, lessons: LessonCtx[], title: string, weekStart: string, total: number, model: AiModel, effort: AiEffort) {
  const label = `Simulado ${formatBR(weekStart).slice(0, 5)}`;
  const previous: string[] = [];
  let done = 0;
  let lastError = '';
  try {
    const targets = Array.from({ length: total }, (_, i) => ({ lesson: lessons[i % lessons.length].n }));
    const plan = answerPlan(total, weekStart.charCodeAt(9) % 5);
    for (let from = 0; from < total; from += BATCH_SIZE) {
      const slice: Slot[] = targets.slice(from, from + BATCH_SIZE).map((t, i) => ({ ...t, letter: plan[from + i], level: LEVELS[(from + i) % LEVELS.length] }));
      let ok: { q: AiQuestion; slot: Slot }[] = [];
      try {
        ok = await produce(slice, { lessons, title, previous, model, effort });
      } catch (e) {
        lastError = (e as Error).message;
        if (e instanceof ApiError && (e.status === 401 || e.status === 429 || e.status === 503)) throw e;
      }
      for (const { q } of ok) {
        done++;
        await saveQuestion(id, done, q, lessons, label, weekStart);
        previous.push(stripHtml(q.statement).slice(0, 90));
      }
      await prisma.simulado.update({ where: { id }, data: { done } });
      if (!ok.length) break;
    }
    const missing = total - done;
    await prisma.simulado.update({
      where: { id },
      data: done === 0 ? { status: 'FAILED', error: lastError || 'Nenhuma questão foi gerada.' } : { status: 'READY', error: missing > 0 ? `Foram geradas ${done} de ${total} questões. ${lastError}`.trim() : '' },
    });
  } catch (e) {
    await prisma.simulado.update({ where: { id }, data: { status: done > 0 ? 'READY' : 'FAILED', error: (e as Error).message.slice(0, 400) } }).catch(() => undefined);
  }
}

async function reapOrphans() {
  const stuck = await prisma.simulado.findMany({ where: { status: 'GENERATING' }, select: { id: true, done: true } });
  for (const s of stuck) {
    if (running.has(s.id)) continue;
    await prisma.simulado.update({ where: { id: s.id }, data: { status: s.done > 0 ? 'READY' : 'FAILED', error: 'A geração foi interrompida (o servidor foi reiniciado).' } });
  }
}

export async function listSimulados() {
  await reapOrphans();
  const rows = await prisma.simulado.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
  const ids = rows.map((r) => r.id);
  const links = await prisma.simuladoQuestion.findMany({ where: { simuladoId: { in: ids } }, include: { question: { select: { deletedAt: true, attempts: { where: { status: 'FINISHED' }, select: { isCorrect: true } } } } } });
  return rows.map((r) => {
    const qs = links.filter((l) => l.simuladoId === r.id && !l.question.deletedAt);
    const answered = qs.filter((l) => l.question.attempts.length > 0).length;
    const correct = qs.filter((l) => l.question.attempts.some((a) => a.isCorrect)).length;
    return { ...r, questionCount: qs.length, answered, correct };
  });
}

export async function getSimulado(id: string) {
  await reapOrphans();
  const s = await prisma.simulado.findUnique({
    where: { id },
    include: {
      questions: {
        orderBy: { position: 'asc' },
        include: { question: { include: { subject: { select: { id: true, name: true, color: true, icon: true } }, attempts: { where: { status: 'FINISHED' }, orderBy: { number: 'desc' }, select: { id: true, isCorrect: true, outcome: true, selectedOption: true, elapsedMs: true } } } } },
      },
    },
  });
  if (!s) throw notFound('Simulado');
  const items = s.questions.filter((q) => !q.question.deletedAt).map((q) => ({
    position: q.position,
    id: q.question.id,
    title: q.question.title,
    difficulty: q.question.difficulty,
    subject: q.question.subject,
    attempts: q.question.attempts.length,
    lastCorrect: q.question.attempts[0]?.isCorrect ?? null,
    lastTimeMs: q.question.attempts[0]?.elapsedMs ?? null,
  }));
  const { questions: _q, ...rest } = s;
  void _q;
  const answered = items.filter((i) => i.attempts > 0).length;
  return { ...rest, items, answered, correct: items.filter((i) => i.lastCorrect).length, bySubject: summarize(items) };
}

function summarize(items: { subject: { name: string } | null; attempts: number; lastCorrect: boolean | null }[]) {
  const m = new Map<string, { name: string; total: number; answered: number; correct: number }>();
  for (const i of items) {
    const name = i.subject?.name ?? 'Sem matéria';
    const c = m.get(norm(name)) ?? { name, total: 0, answered: 0, correct: 0 };
    c.total++;
    if (i.attempts) c.answered++;
    if (i.lastCorrect) c.correct++;
    m.set(norm(name), c);
  }
  return [...m.values()];
}

export async function deleteSimulado(id: string, withQuestions: boolean) {
  const s = await prisma.simulado.findUnique({ where: { id }, include: { questions: true } });
  if (!s) throw notFound('Simulado');
  if (withQuestions) await prisma.question.updateMany({ where: { id: { in: s.questions.map((q) => q.questionId) } }, data: { deletedAt: new Date() } });
  await prisma.simulado.delete({ where: { id } });
}

export async function getAutoEnabled(): Promise<boolean> {
  const p = await prisma.preference.findUnique({ where: { key: 'aiAutoSimulado' } });
  return (p?.value ?? '1') === '1';
}

/**
 * Geração automática semanal: ao abrir o app, se a última semana (dom–sáb) já terminou, teve aulas e
 * ainda não tem simulado, inicia a geração. Idempotente e sem repetir falhas recentes (6 h).
 */
export async function ensureWeeklySimulado(today: string, now = new Date()) {
  if (!(await getAutoEnabled())) return { started: false, reason: 'desativado' as const };
  const w = lastCompletedWeek(today);
  const existing = await prisma.simulado.findMany({ where: { weekStart: w.start, scope: 'WEEK' } });
  if (existing.some((s) => s.status !== 'FAILED')) return { started: false, reason: 'ja-existe' as const };
  if (existing.some((s) => now.getTime() - s.createdAt.getTime() < 6 * 3600_000)) return { started: false, reason: 'falha-recente' as const };
  if ((await countWeekLessons(w.start, w.end)) === 0) return { started: false, reason: 'sem-aulas' as const };
  const sim = await startSimulado(today, { weekStart: w.start, scope: 'WEEK' });
  return { started: true, reason: 'iniciado' as const, id: sim.id };
}

/** Posição de uma questão dentro do simulado a que pertence (para "anterior/próxima" na tela de resolução). null se não for de simulado. */
export async function simuladoContext(questionId: string) {
  const link = await prisma.simuladoQuestion.findFirst({ where: { questionId, simulado: { status: { not: 'FAILED' } } }, orderBy: { simulado: { createdAt: 'desc' } }, select: { simuladoId: true, simulado: { select: { id: true, title: true } } } });
  if (!link) return null;
  const rows = await prisma.simuladoQuestion.findMany({ where: { simuladoId: link.simuladoId, question: { deletedAt: null } }, orderBy: { position: 'asc' }, select: { questionId: true } });
  const i = rows.findIndex((r) => r.questionId === questionId);
  if (i < 0) return null;
  return { simuladoId: link.simulado.id, title: link.simulado.title, position: i + 1, total: rows.length, prevId: rows[i - 1]?.questionId ?? null, nextId: rows[i + 1]?.questionId ?? null };
}
