import { handler, json, qs } from '@/server/http';
import { search } from '@/server/services/search';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  const cats = (p.get('cats') ?? '').split(',').filter(Boolean);
  return json(await search(p.get('q') ?? '', cats));
});
