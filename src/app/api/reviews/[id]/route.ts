import { body, getToday, handler, json } from '@/server/http';
import { rescheduleSchema } from '@/server/schemas';
import { getReview, rescheduleReview } from '@/server/services/reviews';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (req, { params }) => json(await getReview(params.id, getToday(req))));
export const PATCH = handler<{ id: string }>(async (req, { params }) => json(await rescheduleReview(params.id, (await body(req, rescheduleSchema)).date, getToday(req))));
