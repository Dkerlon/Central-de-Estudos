import { handler, json } from '@/server/http';
import { restoreBackup } from '@/server/services/backup';

export const maxDuration = 120;

export const POST = handler(async (req) => json({ ok: true, counts: await restoreBackup(await req.json()) }));
