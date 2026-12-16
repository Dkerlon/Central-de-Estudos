import { body, getToday, handler, json } from '@/server/http';
import { fcApproveSchema } from '@/server/schemas';
import { approveGeneration } from '@/server/services/flashcard-ai';

export const dynamic = 'force-dynamic';

export const POST = handler<{ id: string }>(async (req, { params }) => json(await approveGeneration(params.id, await body(req, fcApproveSchema), getToday(req))));
