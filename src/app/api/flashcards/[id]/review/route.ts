import { body, getToday, handler, json } from '@/server/http';
import { fcReviewSchema } from '@/server/schemas';
import { reviewCard } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const POST = handler<{ id: string }>(async (req, { params }) => json(await reviewCard(params.id, await body(req, fcReviewSchema), new Date(), getToday(req))));
