import { getToday, handler, json } from '@/server/http';
import { lessonStats } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (req, { params }) => json(await lessonStats(params.id, new Date(), getToday(req))));
