import { prisma } from '@/server/db';
import { ApiError, body, handler, json, notFound } from '@/server/http';
import { tagSchema } from '@/server/schemas';

export const PATCH = handler<{ id: string }>(async (req, { params }) => {
  const d = await body(req, tagSchema);
  if (!(await prisma.tag.findUnique({ where: { id: params.id } }))) throw notFound('Etiqueta');
  const all = await prisma.tag.findMany({ where: { NOT: { id: params.id } } });
  if (all.some((t) => t.name.toLowerCase() === d.name.toLowerCase())) throw new ApiError(409, 'Já existe uma etiqueta com esse nome.');
  return json(await prisma.tag.update({ where: { id: params.id }, data: d }));
});

export const DELETE = handler<{ id: string }>(async (_req, { params }) => {
  if (!(await prisma.tag.findUnique({ where: { id: params.id } }))) throw notFound('Etiqueta');
  await prisma.tag.delete({ where: { id: params.id } });
  return json({ ok: true });
});
