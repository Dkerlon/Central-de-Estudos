import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { questionSchema } from '@/server/schemas';
import { getQuestion, softDeleteQuestion, toggleFavorite, updateQuestion } from '@/server/services/questions';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getQuestion(params.id)));
export const PUT = handler<{ id: string }>(async (req, { params }) => json(await updateQuestion(params.id, await body(req, questionSchema))));
export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, z.object({ favorite: z.boolean().optional() }));
  await toggleFavorite(params.id, d.favorite);
  return json({ ok: true });
});
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await softDeleteQuestion(params.id);
  return json({ ok: true });
});
