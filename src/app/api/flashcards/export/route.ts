import { handler, qs } from '@/server/http';
import { exportCsv, exportJson } from '@/server/services/flashcard-io';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const day = new Date().toLocaleDateString('sv');
  if (qs(req).get('format') === 'csv') {
    return new Response(await exportCsv(), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="flashcards-${day}.csv"` } });
  }
  return new Response(JSON.stringify(await exportJson(), null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="flashcards-${day}.json"` } });
});
