import { prisma } from '../db';
import { dateToYmd, diffDays } from '@/lib/dates';
import { errorState } from '@/lib/error-srs';
import { effectiveStatus } from './reviews';
import { getSummary } from './flashcards';

/** Fila única do dia: questões erradas que vencem, revisões de aulas e vocabulário. */
export async function getTreino(today: string) {
  const attempts = await prisma.attempt.findMany({
    where: { status: 'FINISHED', isCorrect: { not: null }, finishedAt: { not: null }, question: { deletedAt: null } },
    select: { questionId: true, isCorrect: true, finishedAt: true },
    orderBy: { finishedAt: 'asc' },
  });
  const byQ = new Map<string, { isCorrect: boolean; date: string }[]>();
  for (const a of attempts) {
    const l = byQ.get(a.questionId) ?? [];
    l.push({ isCorrect: a.isCorrect === true, date: dateToYmd(a.finishedAt!) });
    byQ.set(a.questionId, l);
  }
  const queue = [...byQ.entries()].map(([id, list]) => ({ id, st: errorState(list) })).filter((x): x is { id: string; st: NonNullable<ReturnType<typeof errorState>> } => !!x.st);
  const due = queue.filter((x) => x.st.dueDate <= today).sort((a, b) => (a.st.dueDate < b.st.dueDate ? -1 : 1));
  const upcoming = queue.length - due.length;
  const qs = await prisma.question.findMany({ where: { id: { in: due.slice(0, 40).map((x) => x.id) } }, select: { id: true, title: true, subject: { select: { name: true, color: true } }, topic: { select: { name: true } } } });
  const qMap = new Map(qs.map((q) => [q.id, q]));
  const questions = due.slice(0, 40).map((x) => ({ id: x.id, title: qMap.get(x.id)?.title ?? '', subject: qMap.get(x.id)?.subject ?? null, topic: qMap.get(x.id)?.topic?.name ?? null, box: x.st.box, dueDate: x.st.dueDate, lateDays: Math.max(0, diffDays(today, x.st.dueDate)) }));

  const rv = await prisma.review.findMany({ where: { lesson: { deletedAt: null }, status: { not: 'DONE' }, scheduledDate: { lte: today } }, include: { lesson: { select: { id: true, title: true, subject: { select: { name: true, color: true } } } } }, orderBy: { scheduledDate: 'asc' } });
  const reviews = rv.map((r) => ({ id: r.id, stage: r.stage, scheduledDate: r.scheduledDate, status: effectiveStatus(r, today), lesson: r.lesson })).filter((r) => r.status === 'OVERDUE' || r.status === 'PENDING' || r.status === 'RESCHEDULED');

  const vocab = await getSummary(new Date(), today);
  return { today, questions, questionsTotal: due.length, questionsUpcoming: upcoming, reviews, vocab: { pending: vocab.vocabPending }, theory: { pending: vocab.theoryPending }, total: due.length + reviews.length + vocab.pending };
}
