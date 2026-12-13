import { body, handler, json } from '@/server/http';
import { formulaSchema } from '@/server/schemas';
import { getFormula, softDeleteFormula, updateFormula } from '@/server/services/formulas';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getFormula(params.id)));
export const PUT = handler<{ id: string }>(async (req, { params }) => json(await updateFormula(params.id, await body(req, formulaSchema))));
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await softDeleteFormula(params.id);
  return json({ ok: true });
});
