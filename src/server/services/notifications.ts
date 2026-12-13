import { prisma } from '../db';
import { addDays } from '@/lib/dates';

/** Gera (de forma idempotente) as notificações internas do dia a partir das revisões reais. */
export async function syncNotifications(today: string) {
  const open = await prisma.review.findMany({
    where: { status: { not: 'DONE' }, lesson: { deletedAt: null } },
    include: { lesson: { select: { title: true } } },
  });
  const due = open.filter((r) => r.scheduledDate === today);
  const overdue = open.filter((r) => r.scheduledDate < today);
  const tomorrow = addDays(today, 1);
  const tmr = open.filter((r) => r.scheduledDate === tomorrow);

  const upsert = async (dedupeKey: string, type: string, title: string, body: string, href: string) => {
    await prisma.notification.upsert({
      where: { dedupeKey },
      create: { dedupeKey, type, title, body, href },
      update: { title, body },
    });
  };
  const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

  if (due.length) await upsert(`due:${today}`, 'due', `Você possui ${plural(due.length, 'revisão', 'revisões')} para hoje`, due.slice(0, 3).map((r) => `${r.stage} · ${r.lesson.title}`).join(', '), '/revisoes');
  else await prisma.notification.deleteMany({ where: { dedupeKey: `due:${today}`, read: false } });
  if (overdue.length) await upsert(`overdue:${today}`, 'overdue', `Existem ${plural(overdue.length, 'revisão atrasada', 'revisões atrasadas')}`, 'Reagende ou conclua para manter o ritmo.', '/revisoes#atrasadas');
  if (tmr.length === 1) await upsert(`tomorrow:${tomorrow}`, 'upcoming', `Sua revisão ${tmr[0].stage} está programada para amanhã`, tmr[0].lesson.title, '/revisoes');
  else if (tmr.length > 1) await upsert(`tomorrow:${tomorrow}`, 'upcoming', `${tmr.length} revisões programadas para amanhã`, tmr.slice(0, 3).map((r) => `${r.stage} · ${r.lesson.title}`).join(', '), '/calendario');
}

export async function listNotifications() {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ orderBy: { createdAt: 'desc' }, take: 60 }),
    prisma.notification.count({ where: { read: false } }),
  ]);
  return { items, unread };
}
