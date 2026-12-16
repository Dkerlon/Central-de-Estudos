import { getToday, handler, json } from '@/server/http';
import { getStats } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await getStats(new Date(), getToday(req))));
