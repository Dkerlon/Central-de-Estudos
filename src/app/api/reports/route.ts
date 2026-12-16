import { z } from 'zod';
import { body, getToday, handler, json } from '@/server/http';
import { parseEffort, parseModel } from '@/server/ai/claude';
import { generateReport, getReports } from '@/server/services/weekly-report';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const GET = handler(async () => json(await getReports()));
export const POST = handler(async (req) => {
  const d = await body(req, z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), model: z.string().optional(), effort: z.string().optional() }));
  const today = getToday(req);
  return json(await generateReport(d.day ?? today, today, parseModel(d.model, 'sonnet'), parseEffort(d.effort, 'medium')));
});
