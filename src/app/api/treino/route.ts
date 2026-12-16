import { getToday, handler, json } from '@/server/http';
import { getTreino } from '@/server/services/treino';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await getTreino(getToday(req))));
