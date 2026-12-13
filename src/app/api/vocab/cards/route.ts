import { body, getToday, handler, json, qs } from '@/server/http';
import { vocabCardSchema } from '@/server/schemas';
import { createCard, listCards } from '@/server/services/vocab';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  return json(await listCards({ q: p.get('q') ?? undefined, filter: p.get('filter') || undefined }, new Date(), getToday(req)));
});
export const POST = handler(async (req) => json(await createCard(await body(req, vocabCardSchema), getToday(req)), 201));
