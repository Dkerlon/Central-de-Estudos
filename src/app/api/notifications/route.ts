import { z } from 'zod';
import { prisma } from '@/server/db';
import { body, getToday, handler, json } from '@/server/http';
import { listNotifications, syncNotifications } from '@/server/services/notifications';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await syncNotifications(getToday(req));
  return json(await listNotifications());
});

export const POST = handler(async (req) => {
  const d = await body(req, z.object({ ids: z.array(z.string()).optional(), all: z.boolean().optional(), read: z.boolean().default(true) }));
  if (d.all) await prisma.notification.updateMany({ data: { read: d.read } });
  else if (d.ids?.length) await prisma.notification.updateMany({ where: { id: { in: d.ids } }, data: { read: d.read } });
  return json(await listNotifications());
});

export const DELETE = handler(async () => {
  await prisma.notification.deleteMany({ where: { read: true } });
  return json(await listNotifications());
});
