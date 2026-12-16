import { getToday, handler, json } from '@/server/http';
import { getMetas } from '@/server/services/metas';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await getMetas(getToday(req))));
