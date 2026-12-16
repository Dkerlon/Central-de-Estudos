import { body, handler, json } from '@/server/http';
import { fcImportSchema } from '@/server/schemas';
import { importCards } from '@/server/services/flashcard-io';

export const dynamic = 'force-dynamic';

export const POST = handler(async (req) => json(await importCards(await body(req, fcImportSchema))));
