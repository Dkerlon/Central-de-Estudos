import { body, handler, json } from '@/server/http';
import { repSchema } from '@/server/schemas';
import { listRepertoire, saveRepertoire } from '@/server/services/essays';

export const dynamic = 'force-dynamic';


export const GET = handler(async () => json(await listRepertoire()));
export const POST = handler(async (req) => json(await saveRepertoire(null, await body(req, repSchema)), 201));
