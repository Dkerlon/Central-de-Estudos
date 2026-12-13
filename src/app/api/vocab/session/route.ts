import { getToday, handler, json, qs } from '@/server/http';
import { getSession } from '@/server/services/vocab';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const max = Number(qs(req).get('max'));
  return json(await getSession(Number.isFinite(max) && max > 0 ? max : 20, new Date(), getToday(req)));
});
