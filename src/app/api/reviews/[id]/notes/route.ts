import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { updateReviewNotes } from '@/server/services/ai-improve';

export const dynamic = 'force-dynamic';

const schema = z.object({ recalledNotes: z.string().max(20000).optional(), difficultyNote: z.string().max(20000).optional() });

export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  const r = await updateReviewNotes(params.id, await body(req, schema));
  return json({ id: r.id, recalledNotes: r.recalledNotes, difficultyNote: r.difficultyNote });
});
