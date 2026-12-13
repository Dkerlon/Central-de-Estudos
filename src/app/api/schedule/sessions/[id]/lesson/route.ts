import { body, handler, json } from '@/server/http';
import { sessionLessonSchema } from '@/server/schemas';
import { setSessionLesson } from '@/server/services/schedule';

export const dynamic = 'force-dynamic';

export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  await setSessionLesson(params.id, (await body(req, sessionLessonSchema)).lessonId);
  return json({ ok: true });
});
