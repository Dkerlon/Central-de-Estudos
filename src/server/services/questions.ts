import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import type { QuestionInput } from '../schemas';
import { excerpt, stripHtml } from '@/lib/html';
import { norm, resolveTagIds, subjectSelect } from './common';
import { formulasByIds } from './formulas';

export type AttemptLite = { id: string; number: number; status: string; isCorrect: boolean | null; outcome: string | null; elapsedMs: number; finishedAt: Date | null; startedAt: Date; errorReason: string | null };

export function computeStats(attempts: AttemptLite[]) {
  const finished = attempts.filter((a) => a.status === 'FINISHED');
  const hits = finished.filter((a) => a.isCorrect === true).length;
  const misses = finished.filter((a) => a.isCorrect === false).length;
  const timed = finished.filter((a) => a.elapsedMs > 0);
  const last = finished.reduce<AttemptLite | null>((acc, a) => (!acc || (a.finishedAt ?? 0) > (acc.finishedAt ?? 0) ? a : acc), null);
  return {
    attempts: finished.length,
    inProgress: attempts.length - finished.length,
    hits,
    misses,
    rate: hits + misses > 0 ? hits / (hits + misses) : null,
    avgMs: timed.length ? Math.round(timed.reduce((s, a) => s + a.elapsedMs, 0) / timed.length) : null,
    bestMs: timed.length ? Math.min(...timed.map((a) => a.elapsedMs)) : null,
    lastAttemptAt: last?.finishedAt ?? null,
    lastCorrect: last ? last.isCorrect : null,
  };
}

const listInclude = {
  subject: subjectSelect,
  topic: { select: { id: true, name: true } },
  subtopic: { select: { id: true, name: true } },
  tags: { include: { tag: true } },
  attempts: { select: { id: true, number: true, status: true, isCorrect: true, outcome: true, elapsedMs: true, finishedAt: true, startedAt: true, errorReason: true } },
  _count: { select: { formulas: true } },
} as const;

export type QuestionFilters = {
  q?: string; subjectId?: string; topicId?: string; subtopicId?: string; difficulty?: string; source?: string;
  year?: number; tag?: string; favorite?: boolean; status?: string; sort?: string; kind?: string;
};

export async function listQuestions(f: QuestionFilters) {
  const rows = await prisma.question.findMany({
    where: {
      deletedAt: null,
      ...(f.subjectId ? { subjectId: f.subjectId } : {}),
      ...(f.topicId ? { topicId: f.topicId } : {}),
      ...(f.subtopicId ? { subtopicId: f.subtopicId } : {}),
      ...(f.difficulty ? { difficulty: f.difficulty } : {}),
      ...(f.kind ? { kind: f.kind } : {}),
      ...(f.year ? { year: f.year } : {}),
      ...(f.favorite ? { favorite: true } : {}),
      ...(f.tag ? { tags: { some: { tagId: f.tag } } } : {}),
    },
    include: listInclude,
    orderBy: { createdAt: 'desc' },
  });

  const q = norm(f.q);
  const src = norm(f.source);
  let items = rows.map((r) => ({
    id: r.id,
    title: r.title,
    subject: r.subject,
    topic: r.topic,
    subtopic: r.subtopic,
    source: r.source,
    year: r.year,
    institution: r.institution,
    difficulty: r.difficulty,
    kind: r.kind,
    favorite: r.favorite,
    isDemo: r.isDemo,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    tags: r.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })),
    formulaCount: r._count.formulas,
    excerpt: excerpt(r.statementHtml, 180),
    _text: norm(`${r.title} ${stripHtml(r.statementHtml)} ${r.source ?? ''} ${r.institution ?? ''}`),
    stats: computeStats(r.attempts),
  }));

  if (q) items = items.filter((i) => i._text.includes(q));
  if (src) items = items.filter((i) => norm(`${i.source ?? ''} ${i.institution ?? ''}`).includes(src));
  if (f.status === 'unsolved') items = items.filter((i) => i.stats.attempts === 0);
  if (f.status === 'errors') items = items.filter((i) => i.stats.misses > 0);
  if (f.status === 'low') items = items.filter((i) => i.stats.rate !== null && i.stats.rate < 0.6);
  if (f.status === 'solved') items = items.filter((i) => i.stats.attempts > 0);

  const num = (v: number | null, d: number) => (v === null ? d : v);
  const sorters: Record<string, (a: (typeof items)[0], b: (typeof items)[0]) => number> = {
    recent: (a, b) => +b.createdAt - +a.createdAt,
    oldest: (a, b) => +a.createdAt - +b.createdAt,
    errors: (a, b) => b.stats.misses - a.stats.misses || +b.createdAt - +a.createdAt,
    lowrate: (a, b) => num(a.stats.rate, 2) - num(b.stats.rate, 2),
    avgtime: (a, b) => num(b.stats.avgMs, -1) - num(a.stats.avgMs, -1),
    favorites: (a, b) => Number(b.favorite) - Number(a.favorite) || +b.createdAt - +a.createdAt,
  };
  items.sort(sorters[f.sort ?? 'recent'] ?? sorters.recent);
  return items.map(({ _text, ...rest }) => rest);
}

export async function getQuestion(id: string) {
  const r = await prisma.question.findFirst({
    where: { id, deletedAt: null },
    include: {
      subject: subjectSelect,
      topic: { select: { id: true, name: true } },
      subtopic: { select: { id: true, name: true } },
      options: { orderBy: { position: 'asc' } },
      tags: { include: { tag: true } },
      formulas: { select: { formulaId: true } },
      attempts: { orderBy: { number: 'asc' } },
    },
  });
  if (!r) throw notFound('Questão');
  const { tags, formulas, attempts, ...rest } = r;
  return {
    ...rest,
    tags: tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })),
    formulas: await formulasByIds(formulas.map((f) => f.formulaId)),
    attempts,
    stats: computeStats(attempts),
  };
}

async function validateRefs(input: QuestionInput) {
  if (input.subjectId && !(await prisma.subject.findUnique({ where: { id: input.subjectId } }))) throw new ApiError(400, 'Matéria inexistente.');
  if (input.formulaIds.length) {
    const n = await prisma.formula.count({ where: { id: { in: input.formulaIds }, deletedAt: null } });
    if (n !== new Set(input.formulaIds).size) throw new ApiError(400, 'Alguma fórmula selecionada não existe mais.');
  }
}

export async function createQuestion(input: QuestionInput) {
  await validateRefs(input);
  const id = await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, input.tags);
    const q = await tx.question.create({
      data: {
        title: input.title,
        subjectId: input.subjectId,
        topicId: input.topicId,
        subtopicId: input.subtopicId,
        source: input.source,
        year: input.year,
        institution: input.institution,
        difficulty: input.difficulty,
        kind: input.kind,
        statementHtml: input.statementHtml,
        correctOption: input.kind === 'OBJECTIVE' ? input.correctOption?.toUpperCase() ?? null : null,
        justification: input.justification,
        favorite: input.favorite,
        options: input.kind === 'OBJECTIVE' ? { create: input.options.map((o, i) => ({ label: o.label.toUpperCase(), text: o.text, position: i })) } : undefined,
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
        formulas: { create: Array.from(new Set(input.formulaIds)).map((formulaId) => ({ formulaId })) },
      },
    });
    return q.id;
  });
  return getQuestion(id);
}

export async function updateQuestion(id: string, input: QuestionInput) {
  const exists = await prisma.question.findFirst({ where: { id, deletedAt: null } });
  if (!exists) throw notFound('Questão');
  await validateRefs(input);
  await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, input.tags);
    await tx.questionTag.deleteMany({ where: { questionId: id } });
    await tx.questionFormula.deleteMany({ where: { questionId: id } });
    await tx.questionOption.deleteMany({ where: { questionId: id } });
    await tx.question.update({
      where: { id },
      data: {
        title: input.title,
        subjectId: input.subjectId,
        topicId: input.topicId,
        subtopicId: input.subtopicId,
        source: input.source,
        year: input.year,
        institution: input.institution,
        difficulty: input.difficulty,
        kind: input.kind,
        statementHtml: input.statementHtml,
        correctOption: input.kind === 'OBJECTIVE' ? input.correctOption?.toUpperCase() ?? null : null,
        justification: input.justification,
        favorite: input.favorite,
        options: input.kind === 'OBJECTIVE' ? { create: input.options.map((o, i) => ({ label: o.label.toUpperCase(), text: o.text, position: i })) } : undefined,
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
        formulas: { create: Array.from(new Set(input.formulaIds)).map((formulaId) => ({ formulaId })) },
      },
    });
  });
  return getQuestion(id);
}

export async function softDeleteQuestion(id: string) {
  const r = await prisma.question.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
  if (!r.count) throw notFound('Questão');
}

export async function toggleFavorite(id: string, value?: boolean) {
  const q = await prisma.question.findFirst({ where: { id, deletedAt: null } });
  if (!q) throw notFound('Questão');
  await prisma.question.update({ where: { id }, data: { favorite: value ?? !q.favorite } });
}
