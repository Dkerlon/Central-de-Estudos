import { body, handler, json } from '@/server/http';
import { fcGenerateSchema } from '@/server/schemas';
import { listGenerations, startGeneration } from '@/server/services/flashcard-ai';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => json(await listGenerations()));
export const POST = handler(async (req) => json(await startGeneration(await body(req, fcGenerateSchema)), 202));
