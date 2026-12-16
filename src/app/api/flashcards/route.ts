import { body, getToday, handler, json, qs } from '@/server/http';
import { flashcardSchema } from '@/server/schemas';
import { createCard, listCards } from '@/server/services/flashcards';
import type { FcCategory } from '@/lib/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  const g = (k: string) => p.get(k) || undefined;
  const cat = g('category');
  const limit = Number(p.get('limit'));
  const offset = Number(p.get('offset'));
  return json(await listCards({ category: cat === 'VOCAB' || cat === 'THEORY' ? (cat as FcCategory) : undefined, subjectId: g('subjectId'), topicId: g('topicId'), lessonId: g('lessonId'), deckId: g('deckId'), tag: g('tag'), q: g('q'), status: g('status'), from: g('from'), to: g('to'), limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 1000) : undefined, offset: Number.isFinite(offset) && offset > 0 ? offset : undefined }, new Date(), getToday(req)));
});
export const POST = handler(async (req) => json(await createCard(await body(req, flashcardSchema), getToday(req)), 201));
