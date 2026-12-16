import { getToday, handler, json } from '@/server/http';
import { ensureWeeklyReport } from '@/server/services/weekly-report';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const POST = handler(async (req) => json(await ensureWeeklyReport(getToday(req))));
