import { z } from 'zod';
import { prisma } from '@/server/db';
import { ApiError, body, handler, json } from '@/server/http';
import { removeStored } from '@/server/storage';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const [questions, formulas, lessons] = await Promise.all([
    prisma.question.findMany({ where: { deletedAt: { not: null } }, select: { id: true, title: true, deletedAt: true }, orderBy: { deletedAt: 'desc' } }),
    prisma.formula.findMany({ where: { deletedAt: { not: null } }, select: { id: true, name: true, deletedAt: true }, orderBy: { deletedAt: 'desc' } }),
    prisma.lesson.findMany({ where: { deletedAt: { not: null } }, select: { id: true, title: true, deletedAt: true }, orderBy: { deletedAt: 'desc' } }),
  ]);
  return json([
    ...questions.map((q) => ({ type: 'question', id: q.id, title: q.title, deletedAt: q.deletedAt })),
    ...formulas.map((q) => ({ type: 'formula', id: q.id, title: q.name, deletedAt: q.deletedAt })),
    ...lessons.map((q) => ({ type: 'lesson', id: q.id, title: q.title, deletedAt: q.deletedAt })),
  ]);
});

export const POST = handler(async (req) => {
  const d = await body(req, z.object({ type: z.enum(['question', 'formula', 'lesson']), id: z.string(), action: z.enum(['restore', 'purge']) }));
  const model = { question: prisma.question, formula: prisma.formula, lesson: prisma.lesson }[d.type] as unknown as { updateMany: Function; deleteMany: Function };
  if (d.action === 'restore') {
    const r = await model.updateMany({ where: { id: d.id, deletedAt: { not: null } }, data: { deletedAt: null } });
    if (!r.count) throw new ApiError(404, 'Item não encontrado na lixeira.');
  } else {
    if (d.type === 'question') {
      const atts = await prisma.attachment.findMany({ where: { questionId: d.id } });
      for (const a of atts) await removeStored(a.storedName);
      await prisma.attachment.deleteMany({ where: { questionId: d.id } });
    }
    const r = await model.deleteMany({ where: { id: d.id, deletedAt: { not: null } } });
    if (!r.count) throw new ApiError(404, 'Item não encontrado na lixeira.');
  }
  return json({ ok: true });
});
