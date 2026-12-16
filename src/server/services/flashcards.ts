import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import type { DeckInput, FcSessionInput, FlashcardInput } from '../schemas';
import { addDays, type Ymd } from '@/lib/dates';
import { formatInterval, isDue, previewAll, schedule, type CardState, type SrsCard } from '@/lib/srs';
import { isHardCard, isMastered, stageOf, HARD_DIFFICULTY, HARD_MIN_LAPSES, type FcCategory, type FcFilters, type Rating } from '@/lib/flashcards';
import { norm, resolveTagIds } from './common';

/**
 * Serviço central de Flashcards (vocabulário + conhecimentos teóricos).
 * Agendamento: FSRS (src/lib/srs.ts). É INDEPENDENTE das revisões D1/D7/D30 das aulas (modelo `Review`).
 */

export const INCLUDE = {
  subject: { select: { id: true, name: true, color: true } },
  topic: { select: { id: true, name: true } },
  subtopic: { select: { id: true, name: true } },
  lesson: { select: { id: true, title: true } },
  deck: { select: { id: true, name: true, color: true } },
  tags: { include: { tag: true } },
} satisfies Prisma.FlashcardInclude;
export type Row = Prisma.FlashcardGetPayload<{ include: typeof INCLUDE }>;

type Dto = Omit<Row, 'frontKey' | 'tags'> & { back: string; meaning: string; tags: string[]; stage: ReturnType<typeof stageOf>; pending: boolean; isNew: boolean; hard: boolean };

/** Chave de unicidade: sem acentos, caixa ou espaços repetidos. */
export const frontKeyOf = (front: string) => norm(front).replace(/\s+/g, ' ').trim();

export const toSrs = (r: { state: string; stability: number; difficulty: number; step: number; reps: number; lapses: number; lastReviewAt: Date | null; lastReviewDate: string | null }): SrsCard => ({ state: r.state as CardState, stability: r.stability, difficulty: r.difficulty, step: r.step, reps: r.reps, lapses: r.lapses, lastReviewAt: r.lastReviewAt, lastReviewDate: r.lastReviewDate });

function shape(r: Row, now: Date, today: Ymd, withPreview?: false): Dto;
function shape(r: Row, now: Date, today: Ymd, withPreview: true): Dto & { previews: Record<Rating, string> };
function shape(r: Row, now: Date, today: Ymd, withPreview = false) {
  const { frontKey: _k, tags, back, ...rest } = r;
  void _k;
  const out = {
    ...rest,
    back,
    meaning: back, // alias do módulo de vocabulário original
    tags: tags.map((t) => t.tag.name),
    stage: stageOf(r),
    pending: r.state !== 'NEW' && isDue({ state: r.state as CardState, dueAt: r.dueAt, dueDate: r.dueDate }, now, today),
    isNew: r.state === 'NEW',
    hard: r.state !== 'NEW' && isHardCard(r),
  };
  if (!withPreview) return out;
  const p = previewAll(toSrs(r), now, today);
  return { ...out, previews: { 1: formatInterval(p[1]), 2: formatInterval(p[2]), 3: formatInterval(p[3]), 4: formatInterval(p[4]) } };
}
export { shape };
export type CardDto = Dto;

/* ---------------------------------- CRUD ---------------------------------- */

async function checkRefs(d: { subjectId?: string | null; topicId?: string | null; subtopicId?: string | null; lessonId?: string | null; deckId?: string | null }) {
  const bad = (what: string) => new ApiError(400, `${what} selecionado(a) não existe mais.`);
  if (d.subjectId && !(await prisma.subject.count({ where: { id: d.subjectId } }))) throw bad('A matéria');
  if (d.topicId && !(await prisma.topic.count({ where: { id: d.topicId } }))) throw bad('O assunto');
  if (d.subtopicId && !(await prisma.topic.count({ where: { id: d.subtopicId } }))) throw bad('O subassunto');
  if (d.lessonId && !(await prisma.lesson.count({ where: { id: d.lessonId, deletedAt: null } }))) throw bad('A aula');
  if (d.deckId && !(await prisma.deck.count({ where: { id: d.deckId } }))) throw bad('O baralho');
}

/** Cartão ligado a uma aula/baralho herda matéria e assunto quando eles não foram informados. */
async function inherit<T extends { subjectId?: string | null; topicId?: string | null; subtopicId?: string | null; lessonId?: string | null; deckId?: string | null }>(d: T): Promise<T> {
  const out = { ...d };
  if (out.lessonId) {
    const l = await prisma.lesson.findUnique({ where: { id: out.lessonId }, select: { subjectId: true, topicId: true, subtopicId: true } });
    if (l) { out.subjectId ||= l.subjectId; out.topicId ||= l.topicId; out.subtopicId ||= l.subtopicId; }
  }
  if (out.deckId && !out.subjectId) {
    const k = await prisma.deck.findUnique({ where: { id: out.deckId }, select: { subjectId: true, topicId: true } });
    if (k) { out.subjectId ||= k.subjectId; out.topicId ||= k.topicId; }
  }
  return out;
}

const dup = (c: string) => new ApiError(409, c === 'VOCAB' ? 'Já existe um card com essa palavra ou expressão.' : 'Já existe um cartão com essa frente nesta matéria.');

/** Procura cartão igual (mesma frente normalizada). Vocabulário é único globalmente; teórico, por matéria. */
export async function findDuplicate(category: string, frontKey: string, subjectId: string | null | undefined, excludeId?: string) {
  return prisma.flashcard.findFirst({ where: { category, frontKey, ...(category === 'THEORY' ? { subjectId: subjectId ?? null } : {}), ...(excludeId ? { id: { not: excludeId } } : {}) } });
}

export type CreateMeta = { source?: 'MANUAL' | 'CLAUDE' | 'IMPORT'; generationId?: string | null };

export async function createCard(d: FlashcardInput, today: Ymd = '', meta: CreateMeta = {}) {
  const input = await inherit(d);
  await checkRefs(input);
  const frontKey = frontKeyOf(input.front);
  if (await findDuplicate(input.category, frontKey, input.subjectId)) throw dup(input.category);
  const { tags, ...data } = input;
  const row = await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, tags);
    return tx.flashcard.create({ data: { ...data, frontKey, source: meta.source ?? 'MANUAL', generationId: meta.generationId ?? null, tags: { create: tagIds.map((tagId) => ({ tagId })) } }, include: INCLUDE });
  });
  return shape(row, new Date(), today);
}

/** Edita só o conteúdo e as relações: estado de aprendizagem e histórico de revisões permanecem intactos. */
export async function updateCard(id: string, d: FlashcardInput, today: Ymd = '') {
  const cur = await prisma.flashcard.findUnique({ where: { id } });
  if (!cur) throw notFound('Card');
  const input = await inherit(d);
  await checkRefs(input);
  const frontKey = frontKeyOf(input.front);
  if (await findDuplicate(input.category, frontKey, input.subjectId, id)) throw dup(input.category);
  const { tags, ...data } = input;
  const row = await prisma.$transaction(async (tx) => {
    const tagIds = await resolveTagIds(tx, tags);
    await tx.flashcardTag.deleteMany({ where: { flashcardId: id } });
    return tx.flashcard.update({ where: { id }, data: { ...data, frontKey, tags: { create: tagIds.map((tagId) => ({ tagId })) } }, include: INCLUDE });
  });
  return shape(row, new Date(), today);
}

export async function getCard(id: string, today: Ymd = '') {
  const row = await prisma.flashcard.findUnique({ where: { id }, include: INCLUDE });
  if (!row) throw notFound('Card');
  return shape(row, new Date(), today);
}

export async function deleteCard(id: string) {
  const cur = await prisma.flashcard.findUnique({ where: { id } });
  if (!cur) throw notFound('Card');
  await prisma.flashcard.delete({ where: { id } }); // o histórico do card vai junto (cascade)
}

/* --------------------------------- Filtros -------------------------------- */

function scopeWhere(f: FcFilters): Prisma.FlashcardWhereInput {
  const w: Prisma.FlashcardWhereInput = {};
  if (f.category) w.category = f.category;
  if (f.subjectId) w.subjectId = f.subjectId;
  if (f.topicId) w.OR = [{ topicId: f.topicId }, { subtopicId: f.topicId }];
  if (f.lessonId) w.lessonId = f.lessonId;
  if (f.deckId) w.deckId = f.deckId;
  if (f.tag) w.tags = { some: { tag: { name: f.tag } } };
  if (f.from || f.to) w.createdAt = { ...(f.from ? { gte: new Date(`${f.from}T00:00:00`) } : {}), ...(f.to ? { lte: new Date(`${f.to}T23:59:59.999`) } : {}) };
  return w;
}

const HARD_WHERE: Prisma.FlashcardWhereInput = { state: { not: 'NEW' }, OR: [{ lapses: { gte: HARD_MIN_LAPSES } }, { reps: { gte: 2 }, difficulty: { gte: HARD_DIFFICULTY } }] };

export async function listCards(f: FcFilters & { limit?: number; offset?: number }, now: Date, today: Ymd) {
  const rows = await prisma.flashcard.findMany({ where: scopeWhere(f), include: INCLUDE, orderBy: { createdAt: 'desc' } });
  const q = norm(f.q);
  let items = rows.map((r) => shape(r, now, today));
  if (q) items = items.filter((c) => norm(`${c.front} ${c.back} ${c.context} ${c.example} ${c.synonyms} ${c.antonyms} ${c.notes} ${c.tags.join(' ')}`).includes(q));
  switch (f.status) {
    case 'pending': items = items.filter((c) => c.pending || c.isNew); break;
    case 'due': items = items.filter((c) => c.pending); break;
    case 'new': case 'learning': case 'mastered': items = items.filter((c) => c.stage === f.status); break;
    case 'hard': items = items.filter((c) => c.hard); break;
  }
  const total = items.length;
  const off = f.offset ?? 0;
  return { total, items: f.limit ? items.slice(off, off + f.limit) : items };
}

/* ------------------------------ Fila e sessões ----------------------------- */

export type QueueFilter = FcFilters & { mode?: 'all' | 'due' | 'new' | 'hard' };

/** Ordem da fila: reaprendizagem/aprendizagem vencidas → revisões por data → novos (mais antigos primeiro). */
export async function buildQueue(f: QueueFilter, now: Date, today: Ymd) {
  const base = scopeWhere(f);
  const mode = f.mode ?? 'all';
  const dueWhere: Prisma.FlashcardWhereInput = { ...base, state: { not: 'NEW' }, AND: [{ OR: [{ state: 'REVIEW', dueDate: { lte: today } }, { state: { in: ['LEARNING', 'RELEARNING'] }, dueAt: { lte: now } }] }] };
  if (mode === 'hard') {
    const hard = await prisma.flashcard.findMany({ where: { AND: [base, HARD_WHERE] }, include: INCLUDE });
    return hard.sort((a, b) => b.difficulty - a.difficulty || b.lapses - a.lapses);
  }
  const [due, fresh] = await Promise.all([
    mode === 'new' ? Promise.resolve([] as Row[]) : prisma.flashcard.findMany({ where: dueWhere, include: INCLUDE }),
    mode === 'due' ? Promise.resolve([] as Row[]) : prisma.flashcard.findMany({ where: { ...base, state: 'NEW' }, include: INCLUDE, orderBy: { createdAt: 'asc' } }),
  ]);
  const learn = due.filter((c) => c.state !== 'REVIEW').sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime());
  const rev = due.filter((c) => c.state === 'REVIEW').sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : a.dueDate! > b.dueDate! ? 1 : a.dueAt!.getTime() - b.dueAt!.getTime()));
  return [...learn, ...rev, ...fresh];
}

async function scopeLabel(f: QueueFilter): Promise<string> {
  const parts: string[] = [];
  if (f.deckId) parts.push((await prisma.deck.findUnique({ where: { id: f.deckId }, select: { name: true } }))?.name ?? 'Baralho');
  if (f.lessonId) parts.push(`Aula: ${(await prisma.lesson.findUnique({ where: { id: f.lessonId }, select: { title: true } }))?.title ?? ''}`);
  if (f.subjectId) parts.push((await prisma.subject.findUnique({ where: { id: f.subjectId }, select: { name: true } }))?.name ?? 'Matéria');
  if (f.category) parts.push(f.category === 'VOCAB' ? 'Vocabulário' : 'Conhecimentos teóricos');
  if (f.mode === 'hard') parts.push('Cartões difíceis');
  if (f.mode === 'new') parts.push('Cartões novos');
  if (f.mode === 'due') parts.push('Vencidos');
  return parts.length ? parts.join(' · ') : 'Revisão geral';
}

/** Inicia uma sessão: monta a fila (limitada), registra a sessão e devolve os cartões com a pré-visualização dos intervalos. */
export async function startSession(input: FcSessionInput, now: Date, today: Ymd) {
  const f: QueueFilter = { mode: input.mode, category: input.category, subjectId: input.subjectId ?? undefined, topicId: input.topicId ?? undefined, lessonId: input.lessonId ?? undefined, deckId: input.deckId ?? undefined };
  const queue = await buildQueue(f, now, today);
  const cards = queue.slice(0, input.limit);
  const label = await scopeLabel(f);
  const session = cards.length
    ? await prisma.flashcardSession.create({ data: { scopeLabel: label, filterJson: JSON.stringify(f), deckId: f.deckId ?? null, limitCount: input.limit, queued: cards.length } })
    : null;
  return { sessionId: session?.id ?? null, scopeLabel: label, total: queue.length, cards: cards.map((r) => shape(r, now, today, true)) };
}

/** Encerra a sessão e devolve o resumo: contagem por avaliação, tempo e distribuição. */
export async function finishSession(id: string, now: Date, wallMs?: number) {
  const s = await prisma.flashcardSession.findUnique({ where: { id } });
  if (!s) throw notFound('Sessão');
  const reviews = await prisma.flashcardReview.findMany({ where: { sessionId: id }, select: { rating: true, durationMs: true } });
  const active = reviews.reduce((n, r) => n + (r.durationMs ?? 0), 0);
  const durationMs = s.finishedAt ? s.durationMs : Math.max(active, Math.min(wallMs ?? now.getTime() - s.startedAt.getTime(), 6 * 3600_000));
  if (!s.finishedAt) await prisma.flashcardSession.update({ where: { id }, data: { finishedAt: now, durationMs } });
  return sessionSummary(s.id, s.scopeLabel, reviews, durationMs);
}

function sessionSummary(id: string, scopeLabel: string, reviews: { rating: number }[], durationMs: number) {
  const tally: Record<Rating, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const r of reviews) tally[r.rating as Rating]++;
  return { id, scopeLabel, total: reviews.length, forgotten: tally[1], hard: tally[2], good: tally[3], easy: tally[4], durationMs, tally };
}

export async function getSessionSummary(id: string) {
  const s = await prisma.flashcardSession.findUnique({ where: { id } });
  if (!s) throw notFound('Sessão');
  const reviews = await prisma.flashcardReview.findMany({ where: { sessionId: id }, select: { rating: true } });
  return sessionSummary(s.id, s.scopeLabel, reviews, s.durationMs);
}

export async function reviewCard(id: string, input: { rating: number; expectedReps?: number; durationMs?: number; sessionId?: string }, now: Date, today: Ymd) {
  const rating = input.rating as Rating;
  return prisma.$transaction(async (tx) => {
    const cur = await tx.flashcard.findUnique({ where: { id } });
    if (!cur) throw notFound('Card');
    if (input.expectedReps !== undefined && input.expectedReps !== cur.reps) throw new ApiError(409, 'Este card já foi avaliado em outra aba ou tentativa. Atualize a sessão.');
    const sessionId = input.sessionId && (await tx.flashcardSession.count({ where: { id: input.sessionId } })) ? input.sessionId : null;
    const s = schedule(toSrs(cur), rating, now, today);
    const row = await tx.flashcard.update({
      where: { id },
      data: {
        state: s.card.state, stability: s.card.stability, difficulty: s.card.difficulty, step: s.card.step, reps: s.card.reps, lapses: s.card.lapses,
        hardCount: cur.hardCount + (rating === 1 ? 1 : 0), easyCount: cur.easyCount + (rating === 4 ? 1 : 0),
        intervalDays: s.intervalDays, lastReviewAt: now, lastReviewDate: today, dueAt: s.dueAt, dueDate: s.dueDate,
      },
      include: INCLUDE,
    });
    await tx.flashcardReview.create({
      data: {
        cardId: id, sessionId, rating, reviewedAt: now, reviewedOn: today, stateBefore: cur.state, stateAfter: s.card.state, elapsedDays: s.elapsedDays,
        scheduledDays: s.intervalDays, scheduledMinutes: s.intervalMinutes, stabilityBefore: cur.stability, stabilityAfter: s.card.stability, difficultyAfter: s.card.difficulty, durationMs: input.durationMs ?? null,
      },
    });
    return { card: shape(row, now, today, true), nextInMinutes: s.intervalMinutes, nextInDays: s.intervalDays, nextLabel: formatInterval(s) };
  });
}

/* ------------------------- Resumo, estatísticas, histórico ------------------------- */

/** Resumo leve (botão flutuante, menu, dashboard): quantos cartões aguardam revisão agora. */
export async function getSummary(now: Date, today: Ymd, category?: FcCategory) {
  const cards = await prisma.flashcard.findMany({ where: category ? { category } : {}, select: { category: true, state: true, dueAt: true, dueDate: true, intervalDays: true, reps: true, lapses: true, difficulty: true } });
  let newCount = 0, dueCount = 0, overdue = 0, vocabPending = 0, theoryPending = 0, mastered = 0, hard = 0;
  for (const c of cards) {
    const isNew = c.state === 'NEW';
    const due = !isNew && isDue({ state: c.state as CardState, dueAt: c.dueAt, dueDate: c.dueDate }, now, today);
    if (isNew) newCount++;
    if (due) dueCount++;
    if (due && c.dueDate && c.dueDate < today) overdue++;
    if (isNew || due) { if (c.category === 'VOCAB') vocabPending++; else theoryPending++; }
    if (isMastered(c)) mastered++;
    if (!isNew && isHardCard(c)) hard++;
  }
  return { pending: newCount + dueCount, newCount, dueCount, overdue, vocabPending, theoryPending, mastered, hard, total: cards.length, today };
}

const pct = (a: number, b: number) => (b > 0 ? a / b : null);

export async function getStats(now: Date, today: Ymd, category?: FcCategory) {
  const catWhere = category ? { category } : {};
  const [cards, summary] = await Promise.all([
    prisma.flashcard.findMany({ where: catWhere, select: { id: true, category: true, state: true, intervalDays: true, reps: true, lapses: true, difficulty: true, subjectId: true, topicId: true } }),
    getSummary(now, today, category),
  ]);
  const from30 = addDays(today, -29);
  const from84 = addDays(today, -83);
  const reviews = await prisma.flashcardReview.findMany({ where: { reviewedOn: { gte: from84 }, card: catWhere }, select: { rating: true, reviewedOn: true, durationMs: true, card: { select: { category: true, subjectId: true, topicId: true } } } });
  const last30 = reviews.filter((r) => r.reviewedOn >= from30);
  const before = await prisma.flashcardReview.count({ where: { reviewedOn: { lt: from30 }, card: catWhere } });

  const daily = Array.from({ length: 30 }, (_, i) => ({ date: addDays(from30, i), total: 0, r1: 0, r2: 0, r3: 0, r4: 0, minutes: 0, cumulative: 0 }));
  const idx = new Map(daily.map((d) => [d.date, d]));
  for (const r of last30) {
    const d = idx.get(r.reviewedOn);
    if (!d) continue;
    d.total++;
    d[`r${r.rating}` as 'r1' | 'r2' | 'r3' | 'r4']++;
    d.minutes += (r.durationMs ?? 0) / 60000;
  }
  let run = before;
  for (const d of daily) { run += d.total; d.cumulative = run; d.minutes = Math.round(d.minutes * 10) / 10; }

  // Previsão: quantos cartões de REVIEW vencem em cada um dos próximos 14 dias.
  const upcoming = await prisma.flashcard.findMany({ where: { ...catWhere, state: 'REVIEW', dueDate: { gt: today, lte: addDays(today, 14) } }, select: { dueDate: true } });
  const forecast = Array.from({ length: 14 }, (_, i) => ({ date: addDays(today, i + 1), count: 0 }));
  const fidx = new Map(forecast.map((d) => [d.date, d]));
  for (const u of upcoming) if (u.dueDate && fidx.has(u.dueDate)) fidx.get(u.dueDate)!.count++;

  // Evolução semanal da taxa de lembrança (12 semanas, de 7 em 7 dias terminando hoje).
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const end = addDays(today, -7 * (11 - i));
    const start = addDays(end, -6);
    const rs = reviews.filter((r) => r.reviewedOn >= start && r.reviewedOn <= end);
    return { week: end, total: rs.length, accuracy: pct(rs.filter((r) => r.rating >= 2).length, rs.length) };
  });

  // Desempenho por matéria e por categoria (últimos 84 dias de revisões; cartões = acervo atual).
  const subjectIds = [...new Set(cards.map((c) => c.subjectId).filter(Boolean) as string[])];
  const topicIds = [...new Set(cards.map((c) => c.topicId).filter(Boolean) as string[])];
  const [subjects, topics] = await Promise.all([
    prisma.subject.findMany({ where: { id: { in: subjectIds } }, select: { id: true, name: true, color: true } }),
    prisma.topic.findMany({ where: { id: { in: topicIds } }, select: { id: true, name: true, subject: { select: { name: true } } } }),
  ]);
  const sname = new Map(subjects.map((s) => [s.id, s]));
  const bySubjectMap = new Map<string | null, { cards: number; reviews: number; hits: number; lapses: number }>();
  const slot = <K,>(m: Map<K, { cards: number; reviews: number; hits: number; lapses: number }>, k: K) => m.get(k) ?? m.set(k, { cards: 0, reviews: 0, hits: 0, lapses: 0 }).get(k)!;
  for (const c of cards) { const s = slot(bySubjectMap, c.subjectId); s.cards++; s.lapses += c.lapses; }
  for (const r of reviews) { const s = slot(bySubjectMap, r.card.subjectId); s.reviews++; if (r.rating >= 2) s.hits++; }
  const bySubject = [...bySubjectMap.entries()].map(([id, v]) => ({ id, name: id ? sname.get(id)?.name ?? 'Matéria' : 'Sem matéria', color: id ? sname.get(id)?.color ?? '#64748b' : '#64748b', cards: v.cards, reviews: v.reviews, accuracy: pct(v.hits, v.reviews), lapses: v.lapses })).sort((a, b) => b.reviews - a.reviews || b.cards - a.cards);

  const byCategory = (['VOCAB', 'THEORY'] as FcCategory[]).filter((k) => !category || category === k).map((k) => {
    const rs = reviews.filter((r) => r.card.category === k);
    return { category: k, cards: cards.filter((c) => c.category === k).length, reviews: rs.length, accuracy: pct(rs.filter((r) => r.rating >= 2).length, rs.length) };
  });

  // Assuntos com maior dificuldade de memorização: esquecimentos acumulados + taxa de lembrança.
  const byTopic = new Map<string, { cards: number; lapses: number; reviews: number; hits: number; subject: string; name: string }>();
  const tname = new Map(topics.map((t) => [t.id, t]));
  for (const c of cards) {
    const key = c.topicId ?? (c.subjectId ? `s:${c.subjectId}` : null);
    if (!key) continue;
    const name = c.topicId ? tname.get(c.topicId)?.name ?? 'Assunto' : sname.get(c.subjectId!)?.name ?? 'Matéria';
    const subject = c.topicId ? tname.get(c.topicId)?.subject.name ?? '' : '';
    const t = byTopic.get(key) ?? { cards: 0, lapses: 0, reviews: 0, hits: 0, subject, name };
    t.cards++; t.lapses += c.lapses;
    byTopic.set(key, t);
  }
  for (const r of reviews) {
    const key = r.card.topicId ?? (r.card.subjectId ? `s:${r.card.subjectId}` : null);
    const t = key ? byTopic.get(key) : undefined;
    if (t) { t.reviews++; if (r.rating >= 2) t.hits++; }
  }
  const hardTopics = [...byTopic.values()].filter((t) => t.lapses > 0 || (t.reviews >= 3 && t.hits / t.reviews < 0.8)).map((t) => ({ name: t.name, subject: t.subject, cards: t.cards, lapses: t.lapses, accuracy: pct(t.hits, t.reviews) })).sort((a, b) => b.lapses - a.lapses || (a.accuracy ?? 1) - (b.accuracy ?? 1)).slice(0, 8);

  const todayRow = idx.get(today);
  return {
    today,
    total: cards.length,
    vocab: cards.filter((c) => c.category === 'VOCAB').length,
    theory: cards.filter((c) => c.category === 'THEORY').length,
    reviewedCards: cards.filter((c) => c.reps > 0).length,
    new: summary.newCount,
    pending: summary.pending,
    pendingNew: summary.newCount,
    due: summary.dueCount,
    overdue: summary.overdue,
    learning: cards.filter((c) => stageOf(c) === 'learning').length,
    mastered: summary.mastered,
    hard: summary.hard,
    reviewsToday: todayRow?.total ?? 0,
    accuracy: pct(last30.filter((r) => r.rating >= 2).length, last30.length), // % de avaliações diferentes de "Novamente" (30 dias)
    goodRate: pct(last30.filter((r) => r.rating >= 3).length, last30.length), // % de "Bom" ou "Fácil"
    reviews30: last30.length,
    minutes30: Math.round(daily.reduce((n, d) => n + d.minutes, 0)),
    daily,
    forecast,
    weekly,
    bySubject,
    byCategory,
    hardTopics,
  };
}

export async function listHistory(f: { cardId?: string; limit?: number; offset?: number }) {
  const take = Math.min(200, Math.max(1, f.limit ?? 50));
  const where = f.cardId ? { cardId: f.cardId } : {};
  const [items, total] = await Promise.all([
    prisma.flashcardReview.findMany({ where, orderBy: { reviewedAt: 'desc' }, take, skip: f.offset ?? 0, include: { card: { select: { id: true, front: true, category: true } } } }),
    prisma.flashcardReview.count({ where }),
  ]);
  return { total, items };
}

/* ------------------------------- Aulas e baralhos ------------------------------- */

/** Painel "Flashcards desta aula". */
export async function lessonStats(lessonId: string, now: Date, today: Ymd) {
  const cards = await prisma.flashcard.findMany({ where: { lessonId }, select: { state: true, dueAt: true, dueDate: true, intervalDays: true, reps: true, lapses: true, difficulty: true, lastReviewDate: true } });
  let pending = 0, mastered = 0, hard = 0, last: string | null = null;
  for (const c of cards) {
    if (c.state === 'NEW' || isDue({ state: c.state as CardState, dueAt: c.dueAt, dueDate: c.dueDate }, now, today)) pending++;
    if (isMastered(c)) mastered++;
    if (c.state !== 'NEW' && isHardCard(c)) hard++;
    if (c.lastReviewDate && (!last || c.lastReviewDate > last)) last = c.lastReviewDate;
  }
  return { total: cards.length, pending, mastered, hard, lastReviewDate: last };
}

/** Remove só o vínculo cartão↔aula (os cartões e seu histórico são preservados). */
export async function unlinkLesson(lessonId: string) {
  const r = await prisma.flashcard.updateMany({ where: { lessonId }, data: { lessonId: null } });
  await prisma.deck.updateMany({ where: { lessonId }, data: { lessonId: null } });
  return r.count;
}

export async function listDecks(now: Date, today: Ymd): Promise<import('@/lib/flashcards').FcDeck[]> {
  const decks = await prisma.deck.findMany({ orderBy: { name: 'asc' }, include: { subject: { select: { id: true, name: true, color: true } } } });
  const cards = await prisma.flashcard.findMany({ where: { deckId: { not: null } }, select: { deckId: true, state: true, dueAt: true, dueDate: true, intervalDays: true, reps: true } });
  return decks.map((d) => {
    const mine = cards.filter((c) => c.deckId === d.id);
    const pending = mine.filter((c) => c.state === 'NEW' || isDue({ state: c.state as CardState, dueAt: c.dueAt, dueDate: c.dueDate }, now, today)).length;
    const { subject, createdAt: _c, updatedAt: _u, ...rest } = d;
    void _c; void _u;
    return { ...rest, subject, total: mine.length, pending, mastered: mine.filter(isMastered).length };
  });
}

async function checkDeckRefs(d: DeckInput) {
  if (d.subjectId && !(await prisma.subject.count({ where: { id: d.subjectId } }))) throw new ApiError(400, 'A matéria selecionada não existe mais.');
  if (d.topicId && !(await prisma.topic.count({ where: { id: d.topicId } }))) throw new ApiError(400, 'O assunto selecionado não existe mais.');
  if (d.lessonId && !(await prisma.lesson.count({ where: { id: d.lessonId, deletedAt: null } }))) throw new ApiError(400, 'A aula selecionada não existe mais.');
}

export async function createDeck(d: DeckInput) {
  await checkDeckRefs(d);
  return prisma.deck.create({ data: d });
}
export async function updateDeck(id: string, d: DeckInput) {
  if (!(await prisma.deck.count({ where: { id } }))) throw notFound('Baralho');
  await checkDeckRefs(d);
  return prisma.deck.update({ where: { id }, data: d });
}
/** Excluir o baralho NÃO exclui os cartões: eles só deixam de pertencer a ele. */
export async function deleteDeck(id: string) {
  if (!(await prisma.deck.count({ where: { id } }))) throw notFound('Baralho');
  await prisma.deck.delete({ where: { id } });
}
