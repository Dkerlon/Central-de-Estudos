import { body, getToday, handler, json } from '@/server/http';
import { fcSessionSchema } from '@/server/schemas';
import { startSession } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req) => json(await startSession(await body(req, fcSessionSchema), new Date(), getToday(req))));
