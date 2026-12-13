import { body, handler, json } from '@/server/http';
import { timerSchema } from '@/server/schemas';
import { timerAction } from '@/server/services/attempts';

export const POST = handler<{ id: string }>(async (req, { params }) => json(await timerAction(params.id, (await body(req, timerSchema)).action)));
