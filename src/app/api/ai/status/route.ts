import { handler, json } from '@/server/http';
import { cliStatus } from '@/server/ai/claude';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => json(await cliStatus()));
