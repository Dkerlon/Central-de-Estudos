import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { computeReviewDates, REVIEW_STAGES } from '@/lib/dates';
import type { LessonInput } from '../schemas';
import { resolveTagIds, subjectSelect } from './common';

export async function listLessons(f: { q?: string; subjectId?: string } = {}) {
  const rows = await prisma.lesson.findMany({
    where: { deletedAt: null, ...(f.subjectId ? { subjectId: f.subjectId } : {}) },
    include: { subject: subjectSelect, topic: { select: { id: true, name: true } }, tags: { include: { tag: true } }, reviews: { select: { id: true, stage: true, status: true, scheduledDate: true } } },
    orderBy: [{ studiedOn: 'desc' }, { createdAt: 'desc' }],
  });
  return rows.map(({ tags, ...r }) => ({ ...r, tags: tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })) }));
}

export async function getLesson(id: string) {
  const r = await prisma.lesson.findFirst({
    where: { id, deletedAt: null },
    include: {
      subject: subjectSelect,
      topic: { select: { id: true, name: true } },
      subtopic: { select: { id: true, name: true } },
      tags: { include: { tag: true } },
      formulas: { include: { formula: { include: { subject: subjectSelect } } } },
      reviews: { orderBy: { originalDate: 'asc' } },
    },
  });
  if (!r) throw notFound('Aula');
  const { tags, formulas, ...rest } = r;
  return { ...rest, tags: tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })), formulas: formulas.map((f) => f.formula).filter((f) => !f.deletedAt) };
}

async function checkRefs(input: LessonInput) {
  if (input.formulaIds.length) {
    const n = await prisma.formula.count({ where: { id: { in: input.formulaIds }, deletedAt: null } });
    if (n !== new Set(input.formulaIds).size) throw new ApiError(400, 'Alguma fórmula selecionada não existe mais.');
  }
}

/** Cria a aula e as revisões D1/D7/D30 numa única transação (nunca duplica: índice único lessonId+stage). */
export async function createLesson(input: LessonInput) {
  await checkRefs(input);
  const dates = computeReviewDates(input.studiedOn);
  const id = await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, input.tags);
    const l = await tx.lesson.create({
      data: {
        title: input.title, subjectId: input.subjectId, topicId: input.topicId, subtopicId: input.subtopicId,
        studiedOn: input.studiedOn, summaryHtml: input.summaryHtml, notesHtml: input.notesHtml, keyConceptsHtml: input.keyConceptsHtml, studyMinutes: input.studyMinutes,
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
        formulas: { create: Array.from(new Set(input.formulaIds)).map((formulaId) => ({ formulaId })) },
        reviews: { create: REVIEW_STAGES.map(({ stage }) => ({ stage, originalDate: dates[stage], scheduledDate: dates[stage] })) },
      },
    });
    return l.id;
  });
  return getLesson(id);
}

export async function updateLesson(id: string, input: LessonInput) {
  const cur = await prisma.lesson.findFirst({ where: { id, deletedAt: null } });
  if (!cur) throw notFound('Aula');
  await checkRefs(input);
  await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, input.tags);
    await tx.lessonTag.deleteMany({ where: { lessonId: id } });
    await tx.lessonFormula.deleteMany({ where: { lessonId: id } });
    await tx.lesson.update({
      where: { id },
      data: {
        title: input.title, subjectId: input.subjectId, topicId: input.topicId, subtopicId: input.subtopicId,
        studiedOn: input.studiedOn, summaryHtml: input.summaryHtml, notesHtml: input.notesHtml, keyConceptsHtml: input.keyConceptsHtml, studyMinutes: input.studyMinutes,
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
        formulas: { create: Array.from(new Set(input.formulaIds)).map((formulaId) => ({ formulaId })) },
      },
    });
    if (cur.studiedOn !== input.studiedOn) {
      // Mudou a data de estudo: recalcula só as revisões ainda não concluídas.
      // Revisões já reagendadas manualmente mantêm a data escolhida pelo usuário.
      const dates = computeReviewDates(input.studiedOn);
      for (const { stage } of REVIEW_STAGES) {
        const r = await tx.review.findUnique({ where: { lessonId_stage: { lessonId: id, stage } } });
        if (!r) {
          await tx.review.create({ data: { lessonId: id, stage, originalDate: dates[stage], scheduledDate: dates[stage] } });
        } else if (r.status !== 'DONE') {
          await tx.review.update({ where: { id: r.id }, data: { originalDate: dates[stage], ...(r.status === 'PENDING' ? { scheduledDate: dates[stage] } : {}) } });
        }
      }
    }
  });
  return getLesson(id);
}

export async function softDeleteLesson(id: string) {
  const r = await prisma.lesson.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } });
  if (!r.count) throw notFound('Aula');
}
