import { z } from 'zod';
import { body, getToday, handler, json } from '@/server/http';
import { parseEffort, parseModel } from '@/server/ai/claude';
import { listSimulados, startSimulado } from '@/server/services/simulados';

export const dynamic = 'force-dynamic';

const schema = z.object({
  scope: z.enum(['WEEK', 'ALL']).default('WEEK'),
  count: z.number().int().min(3).max(45).optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
});

export const GET = handler(async () => json(await listSimulados()));

export const POST = handler(async (req) => {
  const d = await body(req, schema);
  const sim = await startSimulado(getToday(req), { scope: d.scope, count: d.count, model: parseModel(d.model, 'sonnet'), effort: parseEffort(d.effort, 'medium') });
  return json(sim, 202);
});
