import { handler, json, qs } from '@/server/http';
import { deleteSimulado, getSimulado } from '@/server/services/simulados';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getSimulado(params.id)));
export const DELETE = handler<{ id: string }>(async (req, { params }) => {
  await deleteSimulado(params.id, qs(req).get('questoes') === '1');
  return json({ ok: true });
});
