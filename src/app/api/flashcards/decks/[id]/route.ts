import { body, handler, json } from '@/server/http';
import { deckSchema } from '@/server/schemas';
import { deleteDeck, updateDeck } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const PUT = handler<{ id: string }>(async (req, { params }) => json(await updateDeck(params.id, await body(req, deckSchema))));
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await deleteDeck(params.id);
  return json({ ok: true });
});
