import { getToday, handler, json, qs } from '@/server/http';
import { listReviews } from '@/server/services/reviews';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  return json(
    await listReviews({
      today: getToday(req),
      from: p.get('from') || undefined,
      to: p.get('to') || undefined,
      stage: p.get('stage') || undefined,
      status: p.get('status') || undefined,
      subjectId: p.get('subjectId') || undefined,
      lessonId: p.get('lessonId') || undefined,
    }),
  );
});
