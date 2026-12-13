import { prisma } from '@/server/db';
import { body, handler, json, notFound } from '@/server/http';
import { subjectSchema } from '@/server/schemas';

export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, subjectSchema);
  if (!(await prisma.subject.findUnique({ where: { id: params.id } }))) throw notFound('Matéria');
  return json(await prisma.subject.update({ where: { id: params.id }, data: d }));
});

export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  if (!(await prisma.subject.findUnique({ where: { id: params.id } }))) throw notFound('Matéria');
  // Questões, aulas e fórmulas ficam "sem matéria" (SetNull); assuntos são removidos junto (Cascade).
  await prisma.subject.delete({ where: { id: params.id } });
  return json({ ok: true });
});
