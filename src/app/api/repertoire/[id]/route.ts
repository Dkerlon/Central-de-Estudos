import { body, handler, json } from '@/server/http';
import { deleteRepertoire, saveRepertoire } from '@/server/services/essays';
import { repSchema } from '@/server/schemas';

export const dynamic = 'force-dynamic';

export const PUT = handler<{ id: string }>(async (req, { params }) => json(await saveRepertoire(params.id, await body(req, repSchema))));
export const DELETE = handler<{ id: string }>(async (_req, { params }) => { await deleteRepertoire(params.id); return json({ ok: true }); });
