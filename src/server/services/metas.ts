import { prisma } from '../db';
import { addDays, dateToYmd, diffDays, startOfWeekW } from '@/lib/dates';

const num = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };

/** Contagem regressiva, metas da semana (domingo a sábado) e projeção pelo ritmo das últimas 4 semanas. */
export async function getMetas(today: string) {
  const prefs = Object.fromEntries((await prisma.preference.findMany({ where: { key: { in: ['enemDate', 'goalQuestionsWeek', 'goalEssaysWeek', 'goalLessonsWeek'] } } })).map((p) => [p.key, p.value]));
  const enemDate = /^\d{4}-\d{2}-\d{2}$/.test(prefs.enemDate ?? '') ? prefs.enemDate : '2027-11-07';
  const goals = { questions: num(prefs.goalQuestionsWeek, 60), essays: num(prefs.goalEssaysWeek, 3), lessons: num(prefs.goalLessonsWeek, 10) };
  const weekStart = startOfWeekW(today, 0);
  const weekEnd = addDays(weekStart, 6);
  const since = addDays(weekStart, -28);

  const [attempts, essays, lessons] = await Promise.all([
    prisma.attempt.findMany({ where: { status: 'FINISHED', finishedAt: { gte: new Date(`${since}T00:00:00`) }, question: { deletedAt: null } }, select: { finishedAt: true } }),
    prisma.essay.findMany({ where: { deletedAt: null, writtenOn: { gte: since } }, select: { writtenOn: true } }),
    prisma.lesson.findMany({ where: { deletedAt: null, studiedOn: { gte: since } }, select: { studiedOn: true } }),
  ]);
  const inWeek = (d: string) => d >= weekStart && d <= weekEnd;
  const done = {
    questions: attempts.filter((a) => inWeek(dateToYmd(a.finishedAt!))).length,
    essays: essays.filter((e) => inWeek(e.writtenOn)).length,
    lessons: lessons.filter((l) => inWeek(l.studiedOn)).length,
  };
  // Ritmo: média semanal das 4 semanas completas anteriores.
  const prevPace = (dates: string[]) => dates.filter((d) => d >= since && d < weekStart).length / 4;
  const pace = { questions: prevPace(attempts.map((a) => dateToYmd(a.finishedAt!))), essays: prevPace(essays.map((e) => e.writtenOn)), lessons: prevPace(lessons.map((l) => l.studiedOn)) };

  const daysLeft = diffDays(enemDate, today);
  const weeksLeft = Math.max(0, daysLeft / 7);
  const totals = { questions: await prisma.attempt.count({ where: { status: 'FINISHED', question: { deletedAt: null } } }), essays: await prisma.essay.count({ where: { deletedAt: null } }) };
  const project = (total: number, p: number, goal: number) => ({ atPace: Math.round(total + p * weeksLeft), atGoal: Math.round(total + goal * weeksLeft) });
  return {
    today, enemDate, daysLeft, weeksLeft: Math.round(weeksLeft), weekStart, weekEnd, goals, done, pace,
    projection: { questions: project(totals.questions, pace.questions, goals.questions), essays: project(totals.essays, pace.essays, goals.essays) },
    // Quanto falta nesta semana e quantos dias restam nela (para sugerir o ritmo diário).
    daysLeftInWeek: Math.max(1, diffDays(weekEnd, today) + 1),
  };
}
