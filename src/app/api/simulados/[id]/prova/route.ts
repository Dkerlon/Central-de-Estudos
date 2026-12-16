import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { getProva, gradeProva } from '@/server/services/prova';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getProva(params.id)));
export const POST = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, z.object({ answers: z.record(z.string(), z.string().max(4).nullable()), elapsedMs: z.number().int().min(0).max(86_400_000) }));
  return json(await gradeProva(params.id, d.answers, d.elapsedMs));
});
