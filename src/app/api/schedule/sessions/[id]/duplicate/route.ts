import { body, handler, json } from '@/server/http';
import { sessionMoveSchema } from '@/server/schemas';
import { duplicateSession } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const POST = handler<{ id: string }>(async (req, { params }) => {
  const { weekId, date } = await body(req, sessionMoveSchema);
  return json({ id: await duplicateSession(params.id, weekId, date) }, 201);
});
