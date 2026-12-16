import { body, getToday, handler, json } from '@/server/http';
import { essaySchema } from '@/server/schemas';
import { listEssays, saveEssay } from '@/server/services/essays';

export const dynamic = 'force-dynamic';


export const GET = handler(async () => json(await listEssays()));
export const POST = handler(async (req) => {
  const d = await body(req, essaySchema);
  return json(await saveEssay(null, { ...d, writtenOn: d.writtenOn ?? getToday(req) }), 201);
});
