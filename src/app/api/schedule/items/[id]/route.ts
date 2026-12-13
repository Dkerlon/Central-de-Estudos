import { body, handler, json } from '@/server/http';
import { itemPatchSchema } from '@/server/schemas';
import { patchItem } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  await patchItem(params.id, await body(req, itemPatchSchema));
  return json({ ok: true });
});
