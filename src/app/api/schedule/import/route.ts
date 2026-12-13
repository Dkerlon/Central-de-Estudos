import { body, getToday, handler, json } from '@/server/http';
import { scheduleImportSchema } from '@/server/schemas';
import { getWeek, importWeek } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req) => {
  const id = await importWeek(await body(req, scheduleImportSchema));
  return json(await getWeek(id, getToday(req)), 201);
});
