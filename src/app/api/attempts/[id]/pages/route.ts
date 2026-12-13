import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { addPage, listPages } from '@/server/services/notebook';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await listPages(params.id)));
export const POST = handler<{ id: string }>(async (req, { params }) => {
  const b = await body(req, z.object({ paper: z.string().optional() }));
  return json(await addPage(params.id, b.paper), 201);
});
