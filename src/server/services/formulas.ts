import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import type { FormulaInput } from '../schemas';
import { norm, resolveTagIds, subjectSelect } from './common';

const include = {
  subject: subjectSelect,
  topic: { select: { id: true, name: true } },
  tags: { include: { tag: true } },
  questions: { select: { questionId: true, question: { select: { id: true, title: true, deletedAt: true } } } },
} as const;

type Row = Awaited<ReturnType<typeof findMany>>[number];

function findMany(where: object) {
  return prisma.formula.findMany({ where, include, orderBy: { name: 'asc' } });
}

function shape(r: Row) {
  const { tags, questions, ...rest } = r;
  const qs = questions.filter((q) => !q.question.deletedAt).map((q) => ({ id: q.question.id, title: q.question.title }));
  return { ...rest, tags: tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })), questions: qs, questionCount: qs.length };
}

export async function listFormulas(f: { q?: string; subjectId?: string; topicId?: string; kind?: string; tag?: string; approx?: boolean }) {
  const rows = await findMany({
    deletedAt: null,
    ...(f.subjectId ? { subjectId: f.subjectId } : {}),
    ...(f.topicId ? { topicId: f.topicId } : {}),
    ...(f.kind ? { kind: f.kind } : {}),
    ...(f.approx ? { isApproximation: true } : {}),
    ...(f.tag ? { tags: { some: { tagId: f.tag } } } : {}),
  });
  const q = norm(f.q);
  const items = rows.map(shape);
  if (!q) return items;
  return items.filter((i) => norm(`${i.name} ${i.latex} ${i.description} ${i.whenToUse} ${i.howToIdentify} ${i.example} ${i.notes} ${i.tags.map((t) => t.name).join(' ')}`).includes(q));
}

export async function formulasByIds(ids: string[]) {
  if (!ids.length) return [];
  return (await findMany({ id: { in: ids }, deletedAt: null })).map(shape);
}

export async function getFormula(id: string) {
  const r = (await findMany({ id, deletedAt: null }))[0];
  if (!r) throw notFound('Fórmula');
  return shape(r);
}

async function findDuplicate(name: string, ignoreId?: string) {
  const all = await prisma.formula.findMany({ where: { deletedAt: null }, select: { id: true, name: true } });
  return all.find((f) => f.id !== ignoreId && norm(f.name).trim() === norm(name).trim());
}

function data(input: FormulaInput) {
  return {
    name: input.name,
    kind: input.kind,
    latex: input.latex,
    description: input.description,
    whenToUse: input.whenToUse,
    howToIdentify: input.howToIdentify,
    example: input.example,
    exampleLatex: input.exampleLatex,
    notes: input.notes,
    isApproximation: input.isApproximation,
    subjectId: input.subjectId,
    topicId: input.topicId,
  };
}

async function setQuestions(tx: Pick<typeof prisma, 'questionFormula' | 'question'>, formulaId: string, ids: string[]) {
  const valid = await tx.question.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true } });
  await tx.questionFormula.deleteMany({ where: { formulaId } });
  if (valid.length) await tx.questionFormula.createMany({ data: valid.map((q) => ({ questionId: q.id, formulaId })) });
}

export async function createFormula(input: FormulaInput) {
  if (!input.force) {
    const dup = await findDuplicate(input.name);
    if (dup) throw new ApiError(409, `Já existe "${dup.name}" na biblioteca. Selecione-a em vez de criar uma duplicata.`, { existingId: dup.id });
  }
  const id = await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, input.tags);
    const f = await tx.formula.create({ data: { ...data(input), tags: { create: tagIds.map((tagId) => ({ tagId })) } } });
    if (input.questionIds?.length) await setQuestions(tx, f.id, input.questionIds);
    return f.id;
  });
  return getFormula(id);
}

export async function updateFormula(id: string, input: FormulaInput) {
  if (!(await prisma.formula.findFirst({ where: { id, deletedAt: null } }))) throw notFound('Fórmula');
  const dup = await findDuplicate(input.name, id);
  if (dup && !input.force) throw new ApiError(409, `Já existe outra fórmula chamada "${dup.name}".`, { existingId: dup.id });
  await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, input.tags);
    await tx.formulaTag.deleteMany({ where: { formulaId: id } });
    await tx.formula.update({ where: { id }, data: { ...data(input), tags: { create: tagIds.map((tagId) => ({ tagId })) } } });
    if (input.questionIds) await setQuestions(tx, id, input.questionIds);
  });
  return getFormula(id);
}

export async function softDeleteFormula(id: string) {
  const r = await prisma.formula.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
  if (!r.count) throw notFound('Fórmula');
}
