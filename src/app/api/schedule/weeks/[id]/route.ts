import { body, getToday, handler, json } from '@/server/http';
import { weekSchema } from '@/server/schemas';
import { deleteWeek, getWeek, updateWeek } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (req, { params }) => json(await getWeek(params.id, getToday(req))));
export const PUT = handler<{ id: string }>(async (req, { params }) => {
  await updateWeek(params.id, await body(req, weekSchema));
  return json(await getWeek(params.id, getToday(req)));
});
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await deleteWeek(params.id);
  return json({ ok: true });
});
