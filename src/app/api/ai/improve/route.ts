import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { parseEffort, parseModel } from '@/server/ai/claude';
import { improveReviewText } from '@/server/services/ai-improve';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const schema = z.object({
  reviewId: z.string().min(1),
  field: z.enum(['recalledNotes', 'difficultyNote']),
  text: z.string().max(20000),
  model: z.string().optional(),
  effort: z.string().optional(),
});

export const POST = handler(async (req) => {
  const d = await body(req, schema);
  return json(await improveReviewText(d.reviewId, d.field, d.text, parseModel(d.model, 'sonnet'), parseEffort(d.effort, 'low')));
});
