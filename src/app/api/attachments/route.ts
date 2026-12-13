import { prisma } from '@/server/db';
import { ApiError, handler, json } from '@/server/http';
import { ALLOWED_MIME, MAX_UPLOAD_BYTES, saveFile, sniffMime } from '@/server/storage';

export const POST = handler(async (req) => {
  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) throw new ApiError(400, 'Envie um arquivo no campo "file".');
  if (file.size === 0) throw new ApiError(400, 'Arquivo vazio.');
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, `Arquivo maior que ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf);
  if (!mime || !ALLOWED_MIME[mime]) throw new ApiError(415, 'Formato não suportado. Use PNG, JPG, WEBP, GIF ou PDF.');
  const storedName = await saveFile(buf, mime);
  const ref = (k: string) => (typeof form.get(k) === 'string' && form.get(k) ? String(form.get(k)) : null);
  const att = await prisma.attachment.create({
    data: { storedName, originalName: file.name.slice(0, 200), mime, size: buf.length, questionId: ref('questionId'), attemptId: ref('attemptId'), lessonId: ref('lessonId') },
  });
  return json({ id: att.id, url: `/api/files/${att.id}`, mime, size: att.size, name: att.originalName }, 201);
});
