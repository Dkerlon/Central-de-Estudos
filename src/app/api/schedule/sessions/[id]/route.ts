import { body, handler, json } from '@/server/http';
import { sessionSchema } from '@/server/schemas';
import { deleteSession, updateSession } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const PUT = handler<{ id: string }>(async (req, { params }) => {
  await updateSession(params.id, await body(req, sessionSchema));
  return json({ ok: true });
});
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await deleteSession(params.id);
  return json({ ok: true });
});
