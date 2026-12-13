import { getToday, handler, json } from '@/server/http';
import { computeStats } from '@/server/services/stats';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await computeStats(getToday(req))));
