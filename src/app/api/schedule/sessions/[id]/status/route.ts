import { body, handler, json } from '@/server/http';
import { sessionStatusSchema } from '@/server/schemas';
import { setSessionStatus } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  await setSessionStatus(params.id, (await body(req, sessionStatusSchema)).status);
  return json({ ok: true });
});
