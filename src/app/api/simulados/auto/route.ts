import { getToday, handler, json } from '@/server/http';
import { ensureWeeklySimulado } from '@/server/services/simulados';

export const dynamic = 'force-dynamic';

/** Chamado pelo app ao abrir: gera o simulado da última semana (dom–sáb) se ainda não existir. */
export const POST = handler(async (req) => json(await ensureWeeklySimulado(getToday(req))));
