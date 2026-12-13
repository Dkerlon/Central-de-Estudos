import { body, getToday, handler, json } from '@/server/http';
import { weekSchema } from '@/server/schemas';
import { createWeek, getWeek, listWeeks } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await listWeeks(getToday(req))));
export const POST = handler(async (req) => {
  const w = await createWeek(await body(req, weekSchema));
  return json(await getWeek(w.id, getToday(req)), 201);
});
