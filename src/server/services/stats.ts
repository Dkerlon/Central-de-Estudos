import { prisma } from '../db';
import { addDays, dateToYmd, diffDays, startOfWeek } from '@/lib/dates';
import { effectiveStatus } from './reviews';

const pct = (h: number, m: number) => (h + m > 0 ? h / (h + m) : null);

/** Todas as estatísticas são calculadas a partir dos registros reais do banco. */
export async function computeStats(today: string) {
  const [questions, attempts, lessons, reviews] = await Promise.all([
    prisma.question.findMany({
      where: { deletedAt: null },
      select: { id: true, title: true, subjectId: true, topicId: true, subtopicId: true, subject: { select: { id: true, name: true, color: true } }, topic: { select: { id: true, name: true } }, subtopic: { select: { name: true } } },
    }),
    prisma.attempt.findMany({ where: { question: { deletedAt: null } }, select: { id: true, questionId: true, status: true, isCorrect: true, outcome: true, elapsedMs: true, finishedAt: true, startedAt: true, errorReason: true, number: true } }),
    prisma.lesson.findMany({ where: { deletedAt: null }, select: { id: true, studiedOn: true, studyMinutes: true, subjectId: true } }),
    prisma.review.findMany({ where: { lesson: { deletedAt: null } }, select: { id: true, stage: true, status: true, scheduledDate: true, completedOn: true, rating: true, lesson: { select: { id: true, title: true, subject: { select: { name: true, color: true } } } } } }),
  ]);

  const qMap = new Map(questions.map((q) => [q.id, q]));
  const finished = attempts.filter((a) => a.status === 'FINISHED' && a.finishedAt);
  const hits = finished.filter((a) => a.isCorrect === true).length;
  const misses = finished.filter((a) => a.isCorrect === false).length;
  const solvedIds = new Set(finished.map((a) => a.questionId));
  const totalSolveMs = attempts.reduce((s, a) => s + a.elapsedMs, 0);
  const timedFinished = finished.filter((a) => a.elapsedMs > 0);

  const rs = reviews.map((r) => ({ ...r, eff: effectiveStatus(r, today) }));
  const done = rs.filter((r) => r.eff === 'DONE');
  const overdue = rs.filter((r) => r.eff === 'OVERDUE');
  const pending = rs.filter((r) => r.eff === 'PENDING' || r.eff === 'RESCHEDULED');
  const dueTodayCount = pending.filter((r) => r.scheduledDate === today).length;

  const cards = {
    questions: questions.length,
    solvedQuestions: solvedIds.size,
    accuracy: pct(hits, misses),
    attempts: finished.length,
    hits,
    misses,
    solveMs: totalSolveMs,
    lessons: lessons.length,
    reviewsPending: pending.length,
    reviewsDueToday: dueTodayCount,
    reviewsOverdue: overdue.length,
    reviewsDone: done.length,
  };

  // --- Séries diárias (últimos 60 dias) ---
  const from60 = addDays(today, -59);
  const day = new Map<string, { date: string; attempts: number; hits: number; misses: number; solvedQuestions: Set<string>; ms: number }>();
  for (let i = 0; i < 60; i++) {
    const d = addDays(from60, i);
    day.set(d, { date: d, attempts: 0, hits: 0, misses: 0, solvedQuestions: new Set(), ms: 0 });
  }
  for (const a of finished) {
    const d = day.get(dateToYmd(a.finishedAt!));
    if (!d) continue;
    d.attempts++;
    d.ms += a.elapsedMs;
    d.solvedQuestions.add(a.questionId);
    if (a.isCorrect === true) d.hits++;
    if (a.isCorrect === false) d.misses++;
  }
  let cumH = 0, cumM = 0;
  // acumulado considera também o histórico anterior à janela para a taxa ser coerente
  for (const a of finished) {
    if (dateToYmd(a.finishedAt!) < from60) {
      if (a.isCorrect === true) cumH++;
      if (a.isCorrect === false) cumM++;
    }
  }
  const daily = [...day.values()].map((d) => {
    cumH += d.hits;
    cumM += d.misses;
    return {
      date: d.date,
      attempts: d.attempts,
      hits: d.hits,
      misses: d.misses,
      questions: d.solvedQuestions.size,
      dayRate: pct(d.hits, d.misses),
      cumulativeRate: pct(cumH, cumM),
      minutes: Math.round(d.ms / 60000),
    };
  });

  // --- Por matéria ---
  const bySubjectMap = new Map<string, { id: string; name: string; color: string; hits: number; misses: number; attempts: number; solved: Set<string>; ms: number }>();
  for (const a of finished) {
    const q = qMap.get(a.questionId);
    const s = q?.subject ?? { id: 'none', name: 'Sem matéria', color: '#94a3b8' };
    const cur = bySubjectMap.get(s.id) ?? { ...s, hits: 0, misses: 0, attempts: 0, solved: new Set<string>(), ms: 0 };
    cur.attempts++;
    cur.ms += a.elapsedMs;
    cur.solved.add(a.questionId);
    if (a.isCorrect === true) cur.hits++;
    if (a.isCorrect === false) cur.misses++;
    bySubjectMap.set(s.id, cur);
  }
  const bySubject = [...bySubjectMap.values()]
    .map((s) => ({ id: s.id, name: s.name, color: s.color, attempts: s.attempts, hits: s.hits, misses: s.misses, rate: pct(s.hits, s.misses), solved: s.solved.size, minutes: Math.round(s.ms / 60000) }))
    .sort((a, b) => b.attempts - a.attempts);

  // --- Assuntos com mais erros ---
  const topicMap = new Map<string, { name: string; subject: string; color: string; hits: number; misses: number }>();
  for (const a of finished) {
    const q = qMap.get(a.questionId);
    if (!q?.topic) continue;
    const key = q.topic.id;
    const cur = topicMap.get(key) ?? { name: q.topic.name, subject: q.subject?.name ?? '', color: q.subject?.color ?? '#94a3b8', hits: 0, misses: 0 };
    if (a.isCorrect === true) cur.hits++;
    if (a.isCorrect === false) cur.misses++;
    topicMap.set(key, cur);
  }
  const topics = [...topicMap.entries()].map(([id, t]) => ({ id, ...t, rate: pct(t.hits, t.misses) }));
  const hardTopics = topics.filter((t) => t.misses > 0).sort((a, b) => b.misses - a.misses || (a.rate ?? 1) - (b.rate ?? 1)).slice(0, 8);

  // --- Motivos de erro ---
  const reasons = new Map<string, number>();
  for (const a of finished) if (a.isCorrect === false && a.errorReason) reasons.set(a.errorReason, (reasons.get(a.errorReason) ?? 0) + 1);
  const errorReasons = [...reasons.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);

  // --- Questões a revisitar: última tentativa errada ou taxa < 60% ---
  const perQuestion = new Map<string, typeof finished>();
  for (const a of finished) perQuestion.set(a.questionId, [...(perQuestion.get(a.questionId) ?? []), a]);
  const revisit = [...perQuestion.entries()]
    .map(([qid, list]) => {
      const sorted = [...list].sort((a, b) => +b.finishedAt! - +a.finishedAt!);
      const h = list.filter((a) => a.isCorrect === true).length;
      const m = list.filter((a) => a.isCorrect === false).length;
      return { id: qid, title: qMap.get(qid)?.title ?? '', subject: qMap.get(qid)?.subject ?? null, rate: pct(h, m), misses: m, lastWrong: sorted[0].isCorrect === false };
    })
    .filter((x) => x.title && (x.lastWrong || (x.rate !== null && x.rate < 0.6)))
    .sort((a, b) => b.misses - a.misses)
    .slice(0, 6);

  // --- Revisões ---
  const weekStart = startOfWeek(today);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(weekStart, -7 * (7 - i)));
  const weeklyDone = weeks.map((w) => ({ week: w, count: done.filter((r) => r.completedOn && r.completedOn >= w && r.completedOn < addDays(w, 7)).length }));
  const dueSoFar = rs.filter((r) => r.eff === 'DONE' || r.scheduledDate <= today).length;
  const byStage = (['D1', 'D7', 'D30'] as const).map((stage) => {
    const l = rs.filter((r) => r.stage === stage);
    return {
      stage,
      total: l.length,
      done: l.filter((r) => r.eff === 'DONE').length,
      pending: l.filter((r) => r.eff === 'PENDING' || r.eff === 'RESCHEDULED').length,
      overdue: l.filter((r) => r.eff === 'OVERDUE').length,
    };
  });
  const ratings = ['EASY', 'OK', 'HARD'].map((rating) => ({ rating, count: done.filter((r) => r.rating === rating).length }));
  const reviewStats = {
    weeklyDone,
    completionRate: dueSoFar > 0 ? done.length / dueSoFar : null,
    byStage,
    ratings,
  };

  // --- Produtividade ---
  const activity: Record<string, number> = {};
  const bump = (d: string | null | undefined) => d && (activity[d] = (activity[d] ?? 0) + 1);
  for (const a of finished) bump(dateToYmd(a.finishedAt!));
  for (const l of lessons) bump(l.studiedOn);
  for (const r of done) bump(r.completedOn);
  const lessonMinutesByDay = new Map<string, number>();
  for (const l of lessons) if (l.studyMinutes) lessonMinutesByDay.set(l.studiedOn, (lessonMinutesByDay.get(l.studiedOn) ?? 0) + l.studyMinutes);
  const studyTime = daily.slice(-30).map((d) => ({ date: d.date, solving: d.minutes, lessons: lessonMinutesByDay.get(d.date) ?? 0 }));
  const productivity = {
    avgMsPerQuestion: timedFinished.length ? Math.round(timedFinished.reduce((s, a) => s + a.elapsedMs, 0) / timedFinished.length) : null,
    studyTime,
    activity,
    lessonMinutesTotal: lessons.reduce((s, l) => s + (l.studyMinutes ?? 0), 0),
  };

  // --- Prioridades ---
  const weakSubjects = bySubject.filter((s) => s.rate !== null && s.id !== 'none').sort((a, b) => (a.rate ?? 1) - (b.rate ?? 1)).slice(0, 4);
  const overdueList = overdue
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
    .slice(0, 6)
    .map((r) => ({ id: r.id, stage: r.stage, scheduledDate: r.scheduledDate, daysLate: diffDays(today, r.scheduledDate), lessonTitle: r.lesson.title, subject: r.lesson.subject }));

  return {
    today,
    cards,
    daily,
    bySubject,
    hardTopics,
    errorReasons,
    reviews: reviewStats,
    productivity,
    priorities: { weakSubjects, hardTopics: hardTopics.slice(0, 4), revisit, overdue: overdueList },
  };
}
