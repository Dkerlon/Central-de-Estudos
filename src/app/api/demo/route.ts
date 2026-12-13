import { getToday, handler, json } from '@/server/http';
import { demoStatus, loadDemo, removeDemo } from '@/server/services/demo';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => json(await demoStatus()));
export const POST = handler(async (req) => json(await loadDemo(getToday(req)), 201));
export const DELETE = handler(async () => json(await removeDemo()));
