import { body, handler, json, qs } from '@/server/http';
import { lessonSchema } from '@/server/schemas';
import { getLesson, softDeleteLesson, updateLesson } from '@/server/services/lessons';
import { unlinkLesson } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getLesson(params.id)));
export const PUT = handler<{ id: string }>(async (req, { params }) => json(await updateLesson(params.id, await body(req, lessonSchema))));
/** `?flashcards=unlink` preserva os flashcards da aula e remove só o vínculo (nunca os exclui). */
export const DELETE = handler<{ id: string }>(async (req, { params }) => {
  await softDeleteLesson(params.id);
  const unlinked = qs(req).get('flashcards') === 'unlink' ? await unlinkLesson(params.id) : 0;
  return json({ ok: true, unlinked });
});
