import { z } from 'zod';
import { prisma } from '@/server/db';
import { ApiError, body, handler, json, notFound } from '@/server/http';

export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, z.object({ name: z.string().trim().min(1, 'Informe o nome.').max(120) }));
  const t = await prisma.topic.findUnique({ where: { id: params.id } });
  if (!t) throw notFound('Assunto');
  const dup = await prisma.topic.findFirst({ where: { subjectId: t.subjectId, parentId: t.parentId, name: d.name, NOT: { id: t.id } } });
  if (dup) throw new ApiError(409, 'Já existe um item com esse nome neste nível.');
  return json(await prisma.topic.update({ where: { id: params.id }, data: d }));
});

export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  if (!(await prisma.topic.findUnique({ where: { id: params.id } }))) throw notFound('Assunto');
  await prisma.topic.delete({ where: { id: params.id } });
  return json({ ok: true });
});
