import { body, getToday, handler, json } from '@/server/http';
import { vocabCardSchema } from '@/server/schemas';
import { deleteCard, updateCard } from '@/server/services/vocab';

export const dynamic = 'force-dynamic';

export const PUT = handler<{ id: string }>(async (req, { params }) => json(await updateCard(params.id, await body(req, vocabCardSchema), getToday(req))));
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await deleteCard(params.id);
  return json({ ok: true });
});
