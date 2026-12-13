import { body, getToday, handler, json } from '@/server/http';
import { reviewCompleteSchema } from '@/server/schemas';
import { completeReview } from '@/server/services/reviews';

export const POST = handler<{ id: string }>(async (req, { params }) => json(await completeReview(params.id, getToday(req), await body(req, reviewCompleteSchema))));
