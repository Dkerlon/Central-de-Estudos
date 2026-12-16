import { Prisma, PrismaClient } from '@prisma/client';

type Cached = { client: PrismaClient; fingerprint: string };
const g = globalThis as unknown as { __prisma?: Cached };

/**
 * Impressão digital do schema carregado (modelos e campos). Em desenvolvimento o cliente fica em cache no
 * `globalThis` para sobreviver ao HMR; depois de `prisma generate` / migração, porém, esse cache guardaria um
 * cliente ANTIGO (sem os modelos novos) e várias rotas passariam a responder 500 até reiniciar o servidor.
 * Comparando a impressão digital, o cliente é recriado sozinho quando o schema muda.
 */
const fingerprint = Prisma.dmmf.datamodel.models.map((m) => `${m.name}:${m.fields.map((f) => f.name).join(',')}`).join('|');

function make(): Cached {
  return { client: new PrismaClient(), fingerprint };
}

let cached = g.__prisma;
if (!cached || cached.fingerprint !== fingerprint) {
  void cached?.client.$disconnect().catch(() => undefined);
  cached = make();
}
if (process.env.NODE_ENV !== 'production') g.__prisma = cached;

export const prisma = cached.client;
