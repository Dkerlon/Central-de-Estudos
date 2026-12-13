import { body, handler, json } from '@/server/http';
import { rescheduleBatchSchema } from '@/server/schemas';
import { rescheduleBatch } from '@/server/services/reviews';

export const POST = handler(async (req) => {
  const d = await body(req, rescheduleBatchSchema);
  return json(await rescheduleBatch(d.ids, d.date, d.perDay));
});
