import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'data', 'uploads'));
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

// SVG fica de fora de propósito (pode conter scripts).
export const ALLOWED_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

export async function saveFile(buf: Buffer, mime: string): Promise<string> {
  const ext = ALLOWED_MIME[mime];
  if (!ext) throw new Error('Tipo de arquivo não permitido.');
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const storedName = `${randomUUID()}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, storedName), buf);
  return storedName;
}

export function filePath(storedName: string): string {
  const p = path.join(UPLOAD_DIR, path.basename(storedName)); // basename evita path traversal
  return p;
}

export async function readStored(storedName: string): Promise<Buffer> {
  return fs.readFile(filePath(storedName));
}

export async function removeStored(storedName: string) {
  await fs.rm(filePath(storedName), { force: true });
}

/** Confere o conteúdo real do arquivo (não confia apenas no mime enviado). */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 4) === '%PDF') return 'application/pdf';
  return null;
}
