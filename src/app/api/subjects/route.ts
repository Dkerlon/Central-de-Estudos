import { prisma } from '@/server/db';
import { body, handler, json } from '@/server/http';
import { subjectSchema } from '@/server/schemas';

export const dynamic = 'force-dynamic';

export const GET = handler(async () => {
  const subjects = await prisma.subject.findMany({
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    include: {
      topics: { orderBy: [{ position: 'asc' }, { name: 'asc' }] },
      _count: { select: { questions: { where: { deletedAt: null } }, lessons: { where: { deletedAt: null } }, formulas: { where: { deletedAt: null } } } },
    },
  });
  return json(subjects);
});

export const POST = handler(async (req) => {
  const d = await body(req, subjectSchema);
  const max = await prisma.subject.aggregate({ _max: { position: true } });
  return json(await prisma.subject.create({ data: { ...d, position: (max._max.position ?? -1) + 1 } }), 201);
});
