import { handler, json } from '@/server/http';
import { simuladoContext } from '@/server/services/simulados';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await simuladoContext(params.id)));
