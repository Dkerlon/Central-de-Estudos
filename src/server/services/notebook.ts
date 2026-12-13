import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { PAPERS } from '../schemas';

const MAX_ELEMENTS = 30000;

async function ensureAttempt(attemptId: string) {
  const a = await prisma.attempt.findUnique({ where: { id: attemptId }, select: { id: true, question: { select: { deletedAt: true } } } });
  if (!a || a.question.deletedAt) throw notFound('Tentativa');
}

/** Garante que `data` é JSON válido no formato do caderno ({v, els: []}); vazio é permitido. */
export function validatePageData(data: string) {
  if (data === '') return;
  let parsed: unknown;
  try { parsed = JSON.parse(data); } catch { throw new ApiError(400, 'Dados da página do caderno inválidos.'); }
  const els = (parsed as { els?: unknown } | null)?.els;
  if (!Array.isArray(els)) throw new ApiError(400, 'Dados da página do caderno inválidos.');
  if (els.length > MAX_ELEMENTS) throw new ApiError(400, 'A página tem elementos demais. Adicione uma nova página.');
}

/** Lista as páginas da tentativa; cria a primeira (em branco) se ainda não existir. */
export async function listPages(attemptId: string) {
  await ensureAttempt(attemptId);
  const read = () => prisma.notebookPage.findMany({ where: { attemptId }, orderBy: { position: 'asc' } });
  let pages = await read();
  if (!pages.length) {
    try { await prisma.notebookPage.create({ data: { attemptId, position: 0 } }); } catch (e) { if ((e as { code?: string }).code !== 'P2002') throw e; /* outra requisição criou */ }
    pages = await read();
  }
  return pages;
}

export async function addPage(attemptId: string, paper?: string) {
  await ensureAttempt(attemptId);
  const p = paper && (PAPERS as readonly string[]).includes(paper) ? paper : 'BLANK';
  for (let i = 0; i < 3; i++) {
    try {
      const last = await prisma.notebookPage.aggregate({ where: { attemptId }, _max: { position: true } });
      return await prisma.notebookPage.create({ data: { attemptId, position: (last._max.position ?? -1) + 1, paper: p } });
    } catch (e) { if ((e as { code?: string }).code !== 'P2002' || i === 2) throw e; }
  }
  throw new ApiError(500, 'Não foi possível criar a página.');
}

export async function patchPage(attemptId: string, pageId: string, p: { data?: string; paper?: string }) {
  const page = await prisma.notebookPage.findFirst({ where: { id: pageId, attemptId } });
  if (!page) throw notFound('Página');
  if (p.data !== undefined) validatePageData(p.data);
  return prisma.notebookPage.update({ where: { id: pageId }, data: { ...(p.data !== undefined ? { data: p.data } : {}), ...(p.paper ? { paper: p.paper } : {}) } });
}

/** Exclui a página e reindexa as seguintes preservando a ordem. O caderno nunca fica sem páginas. */
export async function deletePage(attemptId: string, pageId: string) {
  const pages = await prisma.notebookPage.findMany({ where: { attemptId }, orderBy: { position: 'asc' } });
  const idx = pages.findIndex((x) => x.id === pageId);
  if (idx < 0) throw notFound('Página');
  if (pages.length <= 1) throw new ApiError(409, 'O caderno precisa ter ao menos uma página. Use "Limpar página" para apagar o conteúdo.');
  await prisma.$transaction(async (tx) => {
    await tx.notebookPage.delete({ where: { id: pageId } });
    // Duas fases para não violar o índice único (attemptId, position) ao deslocar.
    const rest = pages.filter((x) => x.id !== pageId);
    for (const [i, pg] of rest.entries()) await tx.notebookPage.update({ where: { id: pg.id }, data: { position: 100000 + i } });
    for (const [i, pg] of rest.entries()) await tx.notebookPage.update({ where: { id: pg.id }, data: { position: i } });
  });
  return listPages(attemptId);
}
