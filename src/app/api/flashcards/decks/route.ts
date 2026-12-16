import { body, getToday, handler, json } from '@/server/http';
import { deckSchema } from '@/server/schemas';
import { createDeck, listDecks } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await listDecks(new Date(), getToday(req))));
export const POST = handler(async (req) => json(await createDeck(await body(req, deckSchema)), 201));
