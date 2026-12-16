import { body, handler, json } from '@/server/http';
import { fcRegenSchema } from '@/server/schemas';
import { regenerateCard } from '@/server/services/flashcard-ai';

export const dynamic = 'force-dynamic';

export const POST = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, fcRegenSchema);
  return json(await regenerateCard(params.id, d.cardId, d.hint));
});
