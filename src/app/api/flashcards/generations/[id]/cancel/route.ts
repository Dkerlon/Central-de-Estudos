import { handler, json } from '@/server/http';
import { cancelGeneration } from '@/server/services/flashcard-ai';

export const dynamic = 'force-dynamic';

export const POST = handler<{ id: string }>(async (_req, { params }) => json(await cancelGeneration(params.id)));
