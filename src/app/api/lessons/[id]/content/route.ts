import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { updateLessonField } from '@/server/services/ai-improve';

export const dynamic = 'force-dynamic';

const schema = z.object({ field: z.enum(['summaryHtml', 'notesHtml', 'keyConceptsHtml']), html: z.string().max(500000) });

/** Grava um campo de conteúdo da aula (aceitar sugestão do Claude ou desfazer). */
export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, schema);
  return json(await updateLessonField(params.id, d.field, d.html));
});
