import { body, getToday, handler, json } from '@/server/http';
import { deleteEssay, getEssay, saveEssay } from '@/server/services/essays';
import { essaySchema } from '@/server/schemas';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getEssay(params.id)));
export const PUT = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, essaySchema);
  return json(await saveEssay(params.id, { ...d, writtenOn: d.writtenOn ?? getToday(req) }));
});
export const DELETE = handler<{ id: string }>(async (_req, { params }) => { await deleteEssay(params.id); return json({ ok: true }); });
