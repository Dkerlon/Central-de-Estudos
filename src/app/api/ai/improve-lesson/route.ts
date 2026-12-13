import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { parseEffort, parseModel } from '@/server/ai/claude';
import { improveLessonField } from '@/server/services/ai-improve';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const schema = z.object({
  lessonId: z.string().min(1),
  field: z.enum(['summaryHtml', 'notesHtml', 'keyConceptsHtml']),
  model: z.string().optional(),
  effort: z.string().optional(),
});

export const POST = handler(async (req) => {
  const d = await body(req, schema);
  return json(await improveLessonField(d.lessonId, d.field, parseModel(d.model, 'sonnet'), parseEffort(d.effort, 'low')));
});
