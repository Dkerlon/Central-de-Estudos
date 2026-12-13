import { body, handler, json } from '@/server/http';
import { lessonSchema } from '@/server/schemas';
import { getLesson, softDeleteLesson, updateLesson } from '@/server/services/lessons';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getLesson(params.id)));
export const PUT = handler<{ id: string }>(async (req, { params }) => json(await updateLesson(params.id, await body(req, lessonSchema))));
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await softDeleteLesson(params.id);
  return json({ ok: true });
});
