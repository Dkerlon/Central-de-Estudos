import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { parseEffort, parseModel } from '@/server/ai/claude';
import { correctEssay } from '@/server/services/essays';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const POST = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, z.object({ model: z.string().optional(), effort: z.string().optional() }));
  return json(await correctEssay(params.id, parseModel(d.model, 'sonnet'), parseEffort(d.effort, 'high')));
});
