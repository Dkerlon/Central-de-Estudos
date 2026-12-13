import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import type { VocabCardInput } from '../schemas';
import { addDays, type Ymd } from '@/lib/dates';
import { MATURE_DAYS, formatInterval, isDue, previewAll, schedule, type CardState, type Rating, type SrsCard } from '@/lib/srs';
import { norm } from './common';

type Row = NonNullable<Awaited<ReturnType<typeof prisma.vocabCard.findUnique>>>;
export type VocabCategory = 'new' | 'learning' | 'mastered';

/** Chave de unicidade: sem acentos, caixa ou espaços repetidos. */
export const frontKeyOf = (front: string) => norm(front).replace(/\s+/g, ' ').trim();

export const categoryOf = (c: { state: string; intervalDays: number }): VocabCategory => (c.state === 'NEW' ? 'new' : c.state === 'REVIEW' && c.intervalDays >= MATURE_DAYS ? 'mastered' : 'learning');

const toSrs = (r: Row): SrsCard => ({ state: r.state as CardState, stability: r.stability, difficulty: r.difficulty, step: r.step, reps: r.reps, lapses: r.lapses, lastReviewAt: r.lastReviewAt, lastReviewDate: r.lastReviewDate });

function shape(r: Row, now: Date, today: Ymd, withPreview?: false): ReturnType<typeof base>;
function shape(r: Row, now: Date, today: Ymd, withPreview: true): ReturnType<typeof base> & { previews: Record<1 | 2 | 3 | 4, string> };
function shape(r: Row, now: Date, today: Ymd, withPreview = false) {
  const out = base(r, now, today);
  if (!withPreview) return out;
  const p = previewAll(toSrs(r), now, today);
  return { ...out, previews: { 1: formatInterval(p[1]), 2: formatInterval(p[2]), 3: formatInterval(p[3]), 4: formatInterval(p[4]) } };
}
export type VocabCardDto = ReturnType<typeof shape>;

function base(r: Row, now: Date, today: Ymd) {
  const { frontKey: _k, ...rest } = r;
  void _k;
  return { ...rest, category: categoryOf(r), pending: r.state !== 'NEW' && isDue({ state: r.state as CardState, dueAt: r.dueAt, dueDate: r.dueDate }, now, today), isNew: r.state === 'NEW' };
}

const dup = () => new ApiError(409, 'Já existe um card com essa palavra ou expressão.');

export async function createCard(d: VocabCardInput, today: Ymd = '') {
  const frontKey = frontKeyOf(d.front);
  if (await prisma.vocabCard.findUnique({ where: { frontKey } })) throw dup();
  const row = await prisma.vocabCard.create({ data: { ...d, frontKey } });
  return shape(row, new Date(), today);
}

/** Edita só o conteúdo: estado de aprendizagem e histórico de revisões permanecem intactos. */
export async function updateCard(id: string, d: VocabCardInput, today: Ymd = '') {
  const cur = await prisma.vocabCard.findUnique({ where: { id } });
  if (!cur) throw notFound('Card');
  const frontKey = frontKeyOf(d.front);
  if (frontKey !== cur.frontKey) {
    const other = await prisma.vocabCard.findUnique({ where: { frontKey } });
    if (other && other.id !== id) throw dup();
  }
  const row = await prisma.vocabCard.update({ where: { id }, data: { ...d, frontKey } });
  return shape(row, new Date(), today);
}

export async function deleteCard(id: string) {
  const cur = await prisma.vocabCard.findUnique({ where: { id } });
  if (!cur) throw notFound('Card');
  await prisma.vocabCard.delete({ where: { id } }); // o histórico do card vai junto (cascade)
}

export async function listCards(f: { q?: string; filter?: string }, now: Date, today: Ymd) {
  const rows = await prisma.vocabCard.findMany({ orderBy: { createdAt: 'desc' } });
  const q = norm(f.q);
  let items = rows.map((r) => shape(r, now, today));
  if (q) items = items.filter((c) => norm(`${c.front} ${c.meaning} ${c.example} ${c.synonyms} ${c.antonyms} ${c.notes}`).includes(q));
  switch (f.filter) {
    case 'pending': items = items.filter((c) => c.pending || c.isNew); break;
    case 'new': case 'learning': case 'mastered': items = items.filter((c) => c.category === f.filter); break;
  }
  return items;
}

/** Ordem da fila: reaprendizagem/aprendizagem vencidas → revisões por data → novos (mais antigos primeiro). */
export async function buildQueue(now: Date, today: Ymd) {
  const [due, fresh] = await Promise.all([
    prisma.vocabCard.findMany({ where: { state: { not: 'NEW' }, OR: [{ state: 'REVIEW', dueDate: { lte: today } }, { state: { in: ['LEARNING', 'RELEARNING'] }, dueAt: { lte: now } }] } }),
    prisma.vocabCard.findMany({ where: { state: 'NEW' }, orderBy: { createdAt: 'asc' } }),
  ]);
  const learn = due.filter((c) => c.state !== 'REVIEW').sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime());
  const rev = due.filter((c) => c.state === 'REVIEW').sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : a.dueDate! > b.dueDate! ? 1 : a.dueAt!.getTime() - b.dueAt!.getTime()));
  return [...learn, ...rev, ...fresh];
}

export async function getSession(max: number, now: Date, today: Ymd) {
  const queue = await buildQueue(now, today);
  const cap = Math.max(1, Math.min(500, max));
  return { total: queue.length, cards: queue.slice(0, cap).map((r) => shape(r, now, today, true)) };
}

/** Resumo leve para o botão flutuante e o menu: quantos cards aguardam revisão agora. */
export async function getSummary(now: Date, today: Ymd) {
  const queue = await buildQueue(now, today);
  const newCount = queue.filter((c) => c.state === 'NEW').length;
  return { pending: queue.length, newCount, dueCount: queue.length - newCount, today };
}

export async function reviewCard(id: string, input: { rating: number; expectedReps?: number; durationMs?: number }, now: Date, today: Ymd) {
  const rating = input.rating as Rating;
  return prisma.$transaction(async (tx) => {
    const cur = await tx.vocabCard.findUnique({ where: { id } });
    if (!cur) throw notFound('Card');
    if (input.expectedReps !== undefined && input.expectedReps !== cur.reps) throw new ApiError(409, 'Este card já foi avaliado em outra aba ou tentativa. Atualize a sessão.');
    const s = schedule(toSrs(cur), rating, now, today);
    const row = await tx.vocabCard.update({
      where: { id },
      data: {
        state: s.card.state, stability: s.card.stability, difficulty: s.card.difficulty, step: s.card.step, reps: s.card.reps, lapses: s.card.lapses,
        hardCount: cur.hardCount + (rating === 1 ? 1 : 0), easyCount: cur.easyCount + (rating === 4 ? 1 : 0),
        intervalDays: s.intervalDays, lastReviewAt: now, lastReviewDate: today, dueAt: s.dueAt, dueDate: s.dueDate,
      },
    });
    await tx.vocabReview.create({
      data: {
        cardId: id, rating, reviewedAt: now, reviewedOn: today, stateBefore: cur.state, stateAfter: s.card.state, elapsedDays: s.elapsedDays,
        scheduledDays: s.intervalDays, scheduledMinutes: s.intervalMinutes, stabilityBefore: cur.stability, stabilityAfter: s.card.stability, difficultyAfter: s.card.difficulty, durationMs: input.durationMs ?? null,
      },
    });
    return { card: shape(row, now, today, true), nextInMinutes: s.intervalMinutes, nextInDays: s.intervalDays, nextLabel: formatInterval(s) };
  });
}

const pct = (a: number, b: number) => (b > 0 ? a / b : null);

export async function getStats(now: Date, today: Ymd) {
  const [cards, summary] = await Promise.all([prisma.vocabCard.findMany({ select: { state: true, intervalDays: true } }), getSummary(now, today)]);
  const from = addDays(today, -29);
  const reviews = await prisma.vocabReview.findMany({ where: { reviewedOn: { gte: from } }, select: { rating: true, reviewedOn: true } });
  const daily = Array.from({ length: 30 }, (_, i) => ({ date: addDays(from, i), total: 0, r1: 0, r2: 0, r3: 0, r4: 0 }));
  const idx = new Map(daily.map((d) => [d.date, d]));
  for (const r of reviews) {
    const d = idx.get(r.reviewedOn);
    if (!d) continue;
    d.total++;
    d[`r${r.rating}` as 'r1' | 'r2' | 'r3' | 'r4']++;
  }
  const hits = reviews.filter((r) => r.rating >= 2).length;
  const good = reviews.filter((r) => r.rating >= 3).length;
  const todayRow = idx.get(today);
  // Previsão: quantos cards de REVIEW vencem em cada um dos próximos 14 dias.
  const upcoming = await prisma.vocabCard.findMany({ where: { state: 'REVIEW', dueDate: { gt: today, lte: addDays(today, 14) } }, select: { dueDate: true } });
  const forecast = Array.from({ length: 14 }, (_, i) => ({ date: addDays(today, i + 1), count: 0 }));
  const fidx = new Map(forecast.map((d) => [d.date, d]));
  for (const u of upcoming) if (u.dueDate && fidx.has(u.dueDate)) fidx.get(u.dueDate)!.count++;
  const by = (c: VocabCategory) => cards.filter((x) => categoryOf(x) === c).length;
  return {
    today,
    total: cards.length,
    new: by('new'),
    pending: summary.pending,
    pendingNew: summary.newCount,
    learning: by('learning'),
    mastered: by('mastered'),
    reviewsToday: todayRow?.total ?? 0,
    accuracy: pct(hits, reviews.length), // % de avaliações diferentes de "Difícil" (30 dias)
    goodRate: pct(good, reviews.length), // % de "Bom" ou "Fácil" (30 dias)
    reviews30: reviews.length,
    daily,
    forecast,
  };
}

export async function listHistory(f: { cardId?: string; limit?: number; offset?: number }) {
  const take = Math.min(200, Math.max(1, f.limit ?? 50));
  const where = f.cardId ? { cardId: f.cardId } : {};
  const [items, total] = await Promise.all([
    prisma.vocabReview.findMany({ where, orderBy: { reviewedAt: 'desc' }, take, skip: f.offset ?? 0, include: { card: { select: { id: true, front: true } } } }),
    prisma.vocabReview.count({ where }),
  ]);
  return { total, items };
}
