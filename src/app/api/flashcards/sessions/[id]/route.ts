import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { finishSession, getSessionSummary } from '@/server/services/flashcards';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getSessionSummary(params.id)));
/** Encerra a sessão e devolve o resumo (cartões, avaliações, tempo). */
export const POST = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, z.object({ wallMs: z.number().int().min(0).max(86_400_000).optional() }));
  return json(await finishSession(params.id, new Date(), d.wallMs));
});
