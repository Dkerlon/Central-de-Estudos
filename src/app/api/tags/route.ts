import { prisma } from '@/server/db';
import { ApiError, body, handler, json } from '@/server/http';
import { tagSchema } from '@/server/schemas';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const tags = await prisma.tag.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { questions: true, formulas: true, lessons: true } } } });
  return json(tags);
});

export const POST = handler(async (req) => {
  const d = await body(req, tagSchema);
  const all = await prisma.tag.findMany();
  if (all.some((t) => t.name.toLowerCase() === d.name.toLowerCase())) throw new ApiError(409, 'Já existe uma etiqueta com esse nome.');
  return json(await prisma.tag.create({ data: d }), 201);
});
