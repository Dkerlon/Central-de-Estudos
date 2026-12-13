import { handler } from '@/server/http';
import { exportBackup } from '@/server/services/backup';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const b = await exportBackup(true);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return new Response(JSON.stringify(b), {
    headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="backup-estudos-${stamp}.json"` },
  });
});
