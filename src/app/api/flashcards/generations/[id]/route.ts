import { body, handler, json } from '@/server/http';
import { fcDraftSchema } from '@/server/schemas';
import { discardGeneration, getGeneration, saveDraft } from '@/server/services/flashcard-ai';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => json(await getGeneration(params.id)));
/** Guarda as edições da prévia (não cria cartões). */
export const PUT = handler<{ id: string }>(async (req, { params }) => json(await saveDraft(params.id, (await body(req, fcDraftSchema)).cards)));
/** Descartar a geração (cancela se ainda estiver rodando). */
export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  await discardGeneration(params.id);
  return json({ ok: true });
});
