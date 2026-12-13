import { body, handler, json } from '@/server/http';
import { attemptPatchSchema } from '@/server/schemas';
import { deleteAttempt, getAttempt, patchAttempt, serializeAttempt } from '@/server/services/attempts';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => {
  const { question: _q, ...a } = await getAttempt(params.id);
  return json(serializeAttempt(a));
});
export const PATCH = handler<{ id: string }>(async (req, { params }) => json(await patchAttempt(params.id, await body(req, attemptPatchSchema))));
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await deleteAttempt(params.id);
  return json({ ok: true });
});
