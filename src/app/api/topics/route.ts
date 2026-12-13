import { prisma } from '@/server/db';
import { ApiError, body, handler, json } from '@/server/http';
import { topicSchema } from '@/server/schemas';

export const POST = handler(async (req) => {
  const d = await body(req, topicSchema);
  if (!(await prisma.subject.findUnique({ where: { id: d.subjectId } }))) throw new ApiError(400, 'Matéria inexistente.');
  if (d.parentId) {
    const p = await prisma.topic.findUnique({ where: { id: d.parentId } });
    if (!p || p.subjectId !== d.subjectId) throw new ApiError(400, 'Assunto pai inválido.');
    if (p.parentId) throw new ApiError(400, 'Subassuntos não podem ter novos níveis (máximo: assunto → subassunto).');
  }
  const dup = await prisma.topic.findFirst({ where: { subjectId: d.subjectId, parentId: d.parentId, name: d.name } });
  if (dup) throw new ApiError(409, 'Já existe um item com esse nome neste nível.');
  const max = await prisma.topic.aggregate({ where: { subjectId: d.subjectId, parentId: d.parentId }, _max: { position: true } });
  return json(await prisma.topic.create({ data: { ...d, position: (max._max.position ?? -1) + 1 } }), 201);
});
