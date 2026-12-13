import { getToday, handler, json } from '@/server/http';
import { reopenReview } from '@/server/services/reviews';

export const POST = handler<{ id: string }>(async (req, { params }) => json(await reopenReview(params.id, getToday(req))));
