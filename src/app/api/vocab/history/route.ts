import { handler, json, qs } from '@/server/http';
import { listHistory } from '@/server/services/vocab';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  return json(await listHistory({ cardId: p.get('cardId') || undefined, limit: Number(p.get('limit')) || undefined, offset: Number(p.get('offset')) || undefined }));
});
