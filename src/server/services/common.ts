import type { Prisma } from '@prisma/client';
import { prisma } from '../db';

type Tx = Prisma.TransactionClient;

/** Resolve nomes de etiquetas em ids, criando as que não existem (sem duplicar). */
export async function resolveTagIds(tx: Tx, names: string[]): Promise<string[]> {
  const unique = Array.from(new Map(names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()).filter(Boolean);
  const ids: string[] = [];
  for (const name of unique) {
    const existing = await tx.tag.findFirst({ where: { name } });
    if (existing) {
      ids.push(existing.id);
      continue;
    }
    // SQLite compara case-sensitive em "=": procura ignorando caixa manualmente
    const all = await tx.tag.findMany();
    const hit = all.find((t) => t.name.toLowerCase() === name.toLowerCase());
    ids.push(hit ? hit.id : (await tx.tag.create({ data: { name } })).id);
  }
  return ids;
}

export const subjectSelect = { select: { id: true, name: true, color: true, icon: true } } as const;

export function norm(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export { prisma };
