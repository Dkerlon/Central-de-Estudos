import { body, getToday, handler, json } from '@/server/http';
import { vocabReviewSchema } from '@/server/schemas';
import { reviewCard } from '@/server/services/vocab';

export const dynamic = 'force-dynamic';

export const POST = handler<{ id: string }>(async (req, { params }) => json(await reviewCard(params.id, await body(req, vocabReviewSchema), new Date(), getToday(req))));
