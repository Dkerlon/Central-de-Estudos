import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { addDays } from '@/lib/dates';
import { subjectSelect } from './common';

export type EffectiveStatus = 'PENDING' | 'DONE' | 'OVERDUE' | 'RESCHEDULED';

export function effectiveStatus(r: { status: string; scheduledDate: string }, today: string): EffectiveStatus {
  if (r.status === 'DONE') return 'DONE';
  if (r.scheduledDate < today) return 'OVERDUE';
  return r.status === 'RESCHEDULED' ? 'RESCHEDULED' : 'PENDING';
}

const include = {
  lesson: { select: { id: true, title: true, studiedOn: true, deletedAt: true, subject: subjectSelect, topic: { select: { id: true, name: true } } } },
} as const;

export async function listReviews(f: { from?: string; to?: string; stage?: string; subjectId?: string; status?: string; lessonId?: string; today: string }) {
  const rows = await prisma.review.findMany({
    where: {
      lesson: { deletedAt: null, ...(f.subjectId ? { subjectId: f.subjectId } : {}) },
      ...(f.lessonId ? { lessonId: f.lessonId } : {}),
      ...(f.stage ? { stage: f.stage } : {}),
      ...(f.from || f.to ? { scheduledDate: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    },
    include,
    orderBy: [{ scheduledDate: 'asc' }, { stage: 'asc' }],
  });
  const items = rows.map((r) => ({ ...r, effectiveStatus: effectiveStatus(r, f.today) }));
  return f.status ? items.filter((i) => i.effectiveStatus === f.status) : items;
}

export async function getReview(id: string, today: string) {
  const r = await prisma.review.findFirst({
    where: { id, lesson: { deletedAt: null } },
    include: {
      lesson: { include: { subject: subjectSelect, topic: { select: { id: true, name: true } }, subtopic: { select: { id: true, name: true } }, formulas: { include: { formula: true } }, tags: { include: { tag: true } } } },
    },
  });
  if (!r) throw notFound('Revisão');
  const { lesson, ...rest } = r;
  return {
    ...rest,
    effectiveStatus: effectiveStatus(r, today),
    lesson: { ...lesson, formulas: lesson.formulas.map((x) => x.formula).filter((f) => !f.deletedAt), tags: lesson.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })) },
  };
}

export async function completeReview(id: string, today: string, p: { rating: string; recalledNotes: string; difficultyNote: string }) {
  const r = await prisma.review.findFirst({ where: { id, lesson: { deletedAt: null } } });
  if (!r) throw notFound('Revisão');
  if (r.status === 'DONE') throw new ApiError(409, 'Esta revisão já foi concluída.');
  await prisma.review.update({
    where: { id },
    data: { status: 'DONE', completedAt: new Date(), completedOn: today, rating: p.rating, recalledNotes: p.recalledNotes, difficultyNote: p.difficultyNote },
  });
  return getReview(id, today);
}

/** Desfaz a conclusão (ex.: clique por engano). A avaliação anterior é descartada. */
export async function reopenReview(id: string, today: string) {
  const r = await prisma.review.findFirst({ where: { id, lesson: { deletedAt: null } } });
  if (!r) throw notFound('Revisão');
  if (r.status !== 'DONE') return getReview(id, today);
  await prisma.review.update({
    where: { id },
    data: { status: r.scheduledDate !== r.originalDate ? 'RESCHEDULED' : 'PENDING', completedAt: null, completedOn: null, rating: null },
  });
  return getReview(id, today);
}

export async function rescheduleReview(id: string, date: string, today: string) {
  const r = await prisma.review.findFirst({ where: { id, lesson: { deletedAt: null } } });
  if (!r) throw notFound('Revisão');
  if (r.status === 'DONE') throw new ApiError(409, 'Revisões concluídas não podem ser reagendadas. Reabra-a primeiro.');
  if (r.scheduledDate !== date) {
    // Atualiza apenas esta revisão: as demais etapas da aula e o registro permanecem intactos (sem duplicar).
    await prisma.review.update({
      where: { id },
      data: { scheduledDate: date, status: date === r.originalDate ? 'PENDING' : 'RESCHEDULED', rescheduleCount: { increment: 1 } },
    });
  }
  return getReview(id, today);
}

export async function rescheduleBatch(ids: string[], date: string, perDay: number) {
  const rows = await prisma.review.findMany({ where: { id: { in: ids }, status: { not: 'DONE' }, lesson: { deletedAt: null } }, orderBy: [{ scheduledDate: 'asc' }, { stage: 'asc' }] });
  if (!rows.length) throw new ApiError(400, 'Nenhuma revisão elegível para reagendar.');
  await prisma.$transaction(
    rows.map((r, i) => {
      const target = perDay > 0 ? addDays(date, Math.floor(i / perDay)) : date;
      return prisma.review.update({
        where: { id: r.id },
        data: { scheduledDate: target, status: target === r.originalDate ? 'PENDING' : 'RESCHEDULED', rescheduleCount: { increment: r.scheduledDate === target ? 0 : 1 } },
      });
    }),
  );
  return { updated: rows.length };
}
