import { prisma } from '@/server/db';
import { handler, notFound } from '@/server/http';
import { readStored } from '@/server/storage';

export const dynamic = 'force-dynamic';

export const GET = handler<{ id: string }>(async (_req, { params }) => {
  const att = await prisma.attachment.findUnique({ where: { id: params.id } });
  if (!att) throw notFound('Arquivo');
  let buf: Buffer;
  try {
    buf = await readStored(att.storedName);
  } catch {
    throw notFound('Arquivo');
  }
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': att.mime,
      'Content-Length': String(buf.length),
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(att.originalName)}`,
    },
  });
});
