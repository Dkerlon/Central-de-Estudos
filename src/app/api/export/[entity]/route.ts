import { handler } from '@/server/http';
import { csvFor } from '@/server/services/backup';

export const dynamic = 'force-dynamic';

export const GET = handler<{ entity: string }>(async (_req, { params }) => {
  const csv = await csvFor(params.entity);
  return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${params.entity}.csv"` } });
});
