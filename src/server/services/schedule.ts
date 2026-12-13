import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { computeWeekStats, deriveSessionStatus, normKey, subjectAlias, weekState, type StudyStatus } from '@/lib/schedule';
import type { ScheduleImportInput, SessionInput, WeekInput } from '../schemas';
import { effectiveStatus } from './reviews';

const sessionInclude = {
  items: { orderBy: { position: 'asc' as const } },
  subject: { select: { id: true, name: true, color: true } },
  lesson: { select: { id: true, title: true, studiedOn: true, deletedAt: true, reviews: { select: { id: true, stage: true, status: true, scheduledDate: true }, orderBy: { originalDate: 'asc' as const } } } },
} as const;

type SessionRow = Awaited<ReturnType<typeof loadSessions>>[number];

function loadSessions(where: object) {
  return prisma.studySession.findMany({ where, include: sessionInclude, orderBy: [{ date: 'asc' }, { startTime: 'asc' }, { position: 'asc' }] });
}

/** Sessão para a tela: aula vinculada (se existir) com o estado efetivo das revisões D1/D7/D30 do módulo de revisões. */
function shape(s: SessionRow, today: string) {
  const { lesson, ...rest } = s;
  const live = lesson && !lesson.deletedAt ? lesson : null;
  return {
    ...rest,
    lesson: live ? { id: live.id, title: live.title, studiedOn: live.studiedOn, reviews: live.reviews.map((r) => ({ id: r.id, stage: r.stage, status: r.status, scheduledDate: r.scheduledDate, effectiveStatus: effectiveStatus(r, today) })) } : null,
  };
}

/* ---------- Matérias (reaproveita as existentes, nunca duplica) ---------- */
export async function resolveSubjectRef(label: string, mainTopic = ''): Promise<{ subjectId: string | null; topicId: string | null }> {
  const alias = subjectAlias(label);
  const subjects = await prisma.subject.findMany({ include: { topics: true } });
  const want = normKey(alias?.subject ?? label);
  let subject = subjects.find((s) => normKey(s.name) === want);
  if (!subject && alias?.createIfMissing) {
    subject = { ...(await prisma.subject.create({ data: { name: alias.subject, color: '#ca8a04', icon: 'book-open', position: subjects.length } })), topics: [] };
  }
  if (!subject) return { subjectId: null, topicId: null };
  const wantTopic = alias?.topic ? normKey(alias.topic) : '';
  const topic = subject.topics.find((t) => !t.parentId && wantTopic && normKey(t.name) === wantTopic) ?? (mainTopic ? subject.topics.find((t) => normKey(t.name) === normKey(mainTopic)) : undefined);
  return { subjectId: subject.id, topicId: topic?.id ?? null };
}

/* ---------- Semanas ---------- */
export async function listWeeks(today: string) {
  const weeks = await prisma.studyWeek.findMany({ include: { sessions: { include: { items: { select: { status: true } } } } }, orderBy: { startDate: 'asc' } });
  return weeks.map(({ sessions, ...w }) => ({ ...w, state: weekState(w, today), stats: computeWeekStats(sessions) }));
}

export async function getWeek(id: string, today: string) {
  const w = await prisma.studyWeek.findUnique({ where: { id } });
  if (!w) throw notFound('Semana');
  const sessions = (await loadSessions({ weekId: id })).map((s) => shape(s, today));
  return { ...w, state: weekState(w, today), stats: computeWeekStats(sessions), sessions };
}

async function assertNoOverlap(start: string, end: string, exceptId?: string) {
  const clash = await prisma.studyWeek.findFirst({ where: { startDate: { lte: end }, endDate: { gte: start }, ...(exceptId ? { NOT: { id: exceptId } } : {}) } });
  if (clash) throw new ApiError(409, `O período se sobrepõe à semana "${clash.name}" (${clash.startDate} a ${clash.endDate}).`, { weekId: clash.id });
}

export async function createWeek(input: WeekInput) {
  await assertNoOverlap(input.startDate, input.endDate);
  return prisma.studyWeek.create({ data: input });
}

export async function updateWeek(id: string, input: WeekInput) {
  const cur = await prisma.studyWeek.findUnique({ where: { id } });
  if (!cur) throw notFound('Semana');
  await assertNoOverlap(input.startDate, input.endDate, id);
  const outside = await prisma.studySession.count({ where: { weekId: id, OR: [{ date: { lt: input.startDate } }, { date: { gt: input.endDate } }] } });
  if (outside) throw new ApiError(400, `Existem ${outside} sessão(ões) fora do novo período. Ajuste as datas ou mova as sessões antes.`);
  return prisma.studyWeek.update({ where: { id }, data: input });
}

export async function deleteWeek(id: string) {
  const cur = await prisma.studyWeek.findUnique({ where: { id } });
  if (!cur) throw notFound('Semana');
  await prisma.studyWeek.delete({ where: { id } });
}

/* ---------- Sessões ---------- */
async function assertDateInWeek(weekId: string, date: string) {
  const w = await prisma.studyWeek.findUnique({ where: { id: weekId } });
  if (!w) throw notFound('Semana');
  if (date < w.startDate || date > w.endDate) throw new ApiError(400, `A data deve estar dentro da semana (${w.startDate} a ${w.endDate}).`);
  return w;
}

function sessionStatusData(status: StudyStatus) {
  return { status, completedAt: status === 'DONE' ? new Date() : null };
}

export async function createSession(weekId: string, input: SessionInput) {
  await assertDateInWeek(weekId, input.date);
  const refs = input.subjectId ? { subjectId: input.subjectId, topicId: input.topicId } : await resolveSubjectRef(input.subjectLabel, input.mainTopic);
  const last = await prisma.studySession.aggregate({ where: { weekId, date: input.date }, _max: { position: true } });
  const { items, ...rest } = input;
  const status = deriveSessionStatus('PENDING', items);
  const s = await prisma.studySession.create({
    data: {
      ...rest, ...refs, weekId, position: (last._max.position ?? -1) + 1, ...sessionStatusData(status),
      items: { create: items.map((i, idx) => ({ title: i.title, teacher: i.teacher, notes: i.notes, status: i.status, position: idx, completedAt: i.status === 'DONE' ? new Date() : null })) },
    },
  });
  return s.id;
}

/** Edita a sessão preservando o progresso: conteúdos com `id` são atualizados no lugar (status mantido), os ausentes são removidos. */
export async function updateSession(id: string, input: SessionInput) {
  const cur = await prisma.studySession.findUnique({ where: { id }, include: { items: true } });
  if (!cur) throw notFound('Sessão');
  await assertDateInWeek(cur.weekId, input.date);
  const { items, ...rest } = input;
  const refs = input.subjectId ? { subjectId: input.subjectId, topicId: input.topicId } : cur.subjectLabel === input.subjectLabel ? { subjectId: cur.subjectId, topicId: cur.topicId } : await resolveSubjectRef(input.subjectLabel, input.mainTopic);
  const known = new Set(cur.items.map((i) => i.id));
  await prisma.$transaction(async (tx) => {
    const keep = new Set(items.filter((i) => i.id && known.has(i.id)).map((i) => i.id!));
    await tx.studyItem.deleteMany({ where: { sessionId: id, id: { notIn: [...keep] } } });
    const finalItems: { status: string }[] = [];
    for (let idx = 0; idx < items.length; idx++) {
      const i = items[idx];
      if (i.id && known.has(i.id)) {
        const before = cur.items.find((x) => x.id === i.id)!;
        const status = i.status ?? before.status;
        await tx.studyItem.update({ where: { id: i.id }, data: { title: i.title, teacher: i.teacher, notes: i.notes, status, position: idx, completedAt: status === 'DONE' ? before.completedAt ?? new Date() : null } });
        finalItems.push({ status });
      } else {
        await tx.studyItem.create({ data: { sessionId: id, title: i.title, teacher: i.teacher, notes: i.notes, status: i.status, position: idx, completedAt: i.status === 'DONE' ? new Date() : null } });
        finalItems.push({ status: i.status });
      }
    }
    const status = deriveSessionStatus(cur.status, finalItems);
    await tx.studySession.update({ where: { id }, data: { ...rest, ...refs, ...(status !== cur.status ? sessionStatusData(status) : {}) } });
  });
}

export async function deleteSession(id: string) {
  if (!(await prisma.studySession.findUnique({ where: { id } }))) throw notFound('Sessão');
  await prisma.studySession.delete({ where: { id } });
}

/** Status direto na visão semanal. "Concluído" conclui os conteúdos; desfazer um "Concluído" reabre os conteúdos que o acompanhavam. */
export async function setSessionStatus(id: string, status: StudyStatus) {
  const cur = await prisma.studySession.findUnique({ where: { id }, include: { items: true } });
  if (!cur) throw notFound('Sessão');
  await prisma.$transaction(async (tx) => {
    if (status === 'DONE') await tx.studyItem.updateMany({ where: { sessionId: id, NOT: { status: 'DONE' } }, data: { status: 'DONE', completedAt: new Date() } });
    else if (cur.status === 'DONE' && status === 'PENDING' && cur.items.length && cur.items.every((i) => i.status === 'DONE')) await tx.studyItem.updateMany({ where: { sessionId: id }, data: { status: 'PENDING', completedAt: null } });
    await tx.studySession.update({ where: { id }, data: sessionStatusData(status) });
  });
}

export async function patchItem(id: string, p: { title?: string; teacher?: string; notes?: string; status?: StudyStatus }) {
  const item = await prisma.studyItem.findUnique({ where: { id } });
  if (!item) throw notFound('Conteúdo');
  await prisma.$transaction(async (tx) => {
    await tx.studyItem.update({ where: { id }, data: { ...p, ...(p.status ? { completedAt: p.status === 'DONE' ? new Date() : null } : {}) } });
    if (!p.status) return;
    const session = await tx.studySession.findUniqueOrThrow({ where: { id: item.sessionId }, include: { items: true } });
    const next = deriveSessionStatus(session.status, session.items);
    if (next !== session.status) await tx.studySession.update({ where: { id: session.id }, data: sessionStatusData(next) });
  });
}

export async function setSessionLesson(id: string, lessonId: string | null) {
  const s = await prisma.studySession.findUnique({ where: { id } });
  if (!s) throw notFound('Sessão');
  if (lessonId) {
    if (!(await prisma.lesson.findFirst({ where: { id: lessonId, deletedAt: null } }))) throw new ApiError(400, 'Aula inexistente.');
    if (s.lessonId && s.lessonId !== lessonId) throw new ApiError(409, 'Esta sessão já está vinculada a outra aula.');
  }
  await prisma.studySession.update({ where: { id }, data: { lessonId } });
}

/** Reprograma: cria uma sessão de recuperação com os conteúdos pendentes e mantém a original intacta (marcada como reprogramada). */
export async function moveSession(id: string, weekId: string, date: string) {
  const s = await prisma.studySession.findUnique({ where: { id }, include: { items: true } });
  if (!s) throw notFound('Sessão');
  if (s.movedAt) throw new ApiError(409, 'Esta sessão já foi reprogramada.');
  await assertDateInWeek(weekId, date);
  const pending = s.items.filter((i) => i.status !== 'DONE');
  if (s.status === 'DONE' || (s.items.length && !pending.length)) throw new ApiError(400, 'Não há pendências para reprogramar.');
  return prisma.$transaction(async (tx) => {
    const copy = await tx.studySession.create({ data: copyData(s, weekId, date, pending), select: { id: true } });
    await tx.studySession.update({ where: { id }, data: { movedAt: new Date() } });
    return copy.id;
  });
}

/** Duplica a sessão (todos os conteúdos voltam a pendente) como sessão de recuperação, sem alterar a original. */
export async function duplicateSession(id: string, weekId: string, date: string) {
  const s = await prisma.studySession.findUnique({ where: { id }, include: { items: true } });
  if (!s) throw notFound('Sessão');
  await assertDateInWeek(weekId, date);
  return (await prisma.studySession.create({ data: copyData(s, weekId, date, s.items), select: { id: true } })).id;
}

type CopySrc = { id: string; startTime: string; endTime: string; subjectLabel: string; subjectId: string | null; topicId: string | null; teacher: string; mainTopic: string; activityType: string; notes: string };

function copyData(s: CopySrc, weekId: string, date: string, items: { title: string; teacher: string; notes: string }[]) {
  return {
    weekId, date, startTime: s.startTime, endTime: s.endTime, subjectLabel: s.subjectLabel, subjectId: s.subjectId, topicId: s.topicId,
    teacher: s.teacher, mainTopic: s.mainTopic, activityType: s.activityType, notes: s.notes, isRecovery: true, originSessionId: s.id,
    items: { create: items.map((i, idx) => ({ title: i.title, teacher: i.teacher, notes: i.notes, position: idx })) },
  };
}

/* ---------- Visão diária ---------- */
export async function getDay(date: string, today: string) {
  const sessions = (await loadSessions({ date })).map((s) => shape(s, today));
  const week = await prisma.studyWeek.findFirst({ where: { startDate: { lte: date }, endDate: { gte: date } } });
  return { date, week: week ? { id: week.id, name: week.name, number: week.number, total: week.total, startDate: week.startDate, endDate: week.endDate } : null, sessions, stats: computeWeekStats(sessions) };
}

/* ---------- Importação ---------- */
/**
 * Importa uma semana já interpretada/confirmada. Nunca sobrescreve sem pedido explícito:
 *  - create: falha com 409 se houver semana no mesmo período;
 *  - append: acrescenta as sessões à semana existente;
 *  - replace: substitui a semana existente (apaga as sessões e o progresso dela).
 */
export async function importWeek(input: ScheduleImportInput) {
  const { week, sessions, mode } = input;
  const clash = await prisma.studyWeek.findFirst({ where: { startDate: { lte: week.endDate }, endDate: { gte: week.startDate } }, include: { _count: { select: { sessions: true } } } });
  if (clash && mode === 'create') throw new ApiError(409, `Já existe a semana "${clash.name}" neste período (${clash._count.sessions} sessões).`, { weekId: clash.id, sessions: clash._count.sessions, name: clash.name });
  for (const s of sessions) if (s.date < week.startDate || s.date > week.endDate) throw new ApiError(400, `Sessão de ${s.date} fora do período da semana.`);

  const refCache = new Map<string, { subjectId: string | null; topicId: string | null }>();
  const refs = async (label: string, mainTopic: string) => {
    const k = `${normKey(label)}|${normKey(mainTopic)}`;
    if (!refCache.has(k)) refCache.set(k, await resolveSubjectRef(label, mainTopic));
    return refCache.get(k)!;
  };
  const prepared: { s: ScheduleImportInput['sessions'][number]; r: { subjectId: string | null; topicId: string | null } }[] = [];
  for (const s of sessions) prepared.push({ s, r: await refs(s.subjectLabel, s.mainTopic) });

  const weekId = await prisma.$transaction(async (tx) => {
    let target = clash && mode !== 'create' ? clash : null;
    if (target && mode === 'replace') {
      await tx.studySession.deleteMany({ where: { weekId: target.id } });
      await tx.studyWeek.update({ where: { id: target.id }, data: { name: week.name, number: week.number, total: week.total, startDate: week.startDate, endDate: week.endDate, ...(week.notes ? { notes: week.notes } : {}) } });
    }
    const id = target ? target.id : (await tx.studyWeek.create({ data: week })).id;
    const counters = new Map<string, number>();
    if (target && mode === 'append') for (const g of await tx.studySession.groupBy({ by: ['date'], where: { weekId: id }, _max: { position: true } })) counters.set(g.date, (g._max.position ?? -1) + 1);
    for (const { s, r } of prepared) {
      const pos = counters.get(s.date) ?? 0;
      counters.set(s.date, pos + 1);
      const { items, ...rest } = s;
      await tx.studySession.create({
        data: {
          ...rest, ...r, weekId: id, position: pos, status: deriveSessionStatus('PENDING', items),
          items: { create: items.map((i, idx) => ({ title: i.title, teacher: i.teacher, notes: i.notes, status: i.status, position: idx })) },
        },
      });
    }
    return id;
  });
  return weekId;
}
