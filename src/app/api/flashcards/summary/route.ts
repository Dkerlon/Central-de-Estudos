import { getToday, handler, json } from '@/server/http';
import { getSummary } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await getSummary(new Date(), getToday(req))));
