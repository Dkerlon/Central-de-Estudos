import { ApiError, getToday, handler, json, qs } from '@/server/http';
import { isValidYmd } from '@/lib/dates';
import { getDay } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const date = qs(req).get('date');
  if (!isValidYmd(date)) throw new ApiError(400, 'Informe a data (AAAA-MM-DD).');
  return json(await getDay(date, getToday(req)));
});
