import { body, handler, json } from '@/server/http';
import { attemptFinishSchema } from '@/server/schemas';
import { finishAttempt } from '@/server/services/attempts';

export const POST = handler<{ id: string }>(async (req, { params }) => json(await finishAttempt(params.id, await body(req, attemptFinishSchema))));
