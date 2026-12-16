import { body, getToday, handler, json } from '@/server/http';
import { flashcardSchema } from '@/server/schemas';
import { deleteCard, getCard, updateCard } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (req, { params }) => json(await getCard(params.id, getToday(req))));
export const PUT = handler<{ id: string }>(async (req, { params }) => json(await updateCard(params.id, await body(req, flashcardSchema), getToday(req))));
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await deleteCard(params.id);
  return json({ ok: true });
});
