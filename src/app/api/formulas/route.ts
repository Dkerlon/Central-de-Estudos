import { body, handler, json, qs } from '@/server/http';
import { formulaSchema } from '@/server/schemas';
import { createFormula, listFormulas } from '@/server/services/formulas';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  return json(await listFormulas({ q: p.get('q') ?? undefined, subjectId: p.get('subjectId') || undefined, topicId: p.get('topicId') || undefined, kind: p.get('kind') || undefined, tag: p.get('tag') || undefined, approx: p.get('approx') === '1' }));
});
export const POST = handler(async (req) => json(await createFormula(await body(req, formulaSchema)), 201));
