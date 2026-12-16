import { handler, json, qs } from '@/server/http';
import { listHistory } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  const n = (k: string) => { const v = Number(p.get(k)); return Number.isFinite(v) && v > 0 ? v : undefined; };
  return json(await listHistory({ cardId: p.get('cardId') || undefined, limit: n('limit'), offset: n('offset') }));
});
