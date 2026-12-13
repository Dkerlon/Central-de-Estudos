import { handler, json } from '@/server/http';
import { createAttempt } from '@/server/services/attempts';

export const POST = handler<{ id: string }>(async (_req, { params }) => json(await createAttempt(params.id), 201));
