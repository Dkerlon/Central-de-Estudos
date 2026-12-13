import { body, handler, json } from '@/server/http';
import { sessionCreateSchema } from '@/server/schemas';
import { createSession } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req) => {
  const { weekId, ...input } = await body(req, sessionCreateSchema);
  return json({ id: await createSession(weekId, input) }, 201);
});
