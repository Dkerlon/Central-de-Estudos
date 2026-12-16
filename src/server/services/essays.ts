import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { runClaude, structuredOf, type AiEffort, type AiModel } from '../ai/claude';
import { ESSAY_SCHEMA, ESSAY_SYSTEM } from '../ai/prompts';

export type EssayFeedback = {
  competencias: { id: number; nota: number; justificativa: string; melhorar: string }[];
  alertas: string[];
  erros: { trecho: string; tipo: string; sugestao: string }[];
  repertorio: string;
  resumo: string;
  proposta: string;
};

/** Linhas estimadas de uma redação manuscrita (≈ 10 palavras por linha). */
export const estimateLines = (t: string) => Math.ceil(wordCount(t) / 10);
export const wordCount = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

const snap = (n: unknown) => {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Math.max(0, Math.min(200, Math.round(v / 40) * 40));
};

export async function listEssays() {
  const rows = await prisma.essay.findMany({ where: { deletedAt: null }, orderBy: [{ writtenOn: 'desc' }, { createdAt: 'desc' }], select: { id: true, title: true, writtenOn: true, minutes: true, status: true, c1: true, c2: true, c3: true, c4: true, c5: true, totalScore: true, textBody: true } });
  return rows.map(({ textBody, ...r }) => ({ ...r, words: wordCount(textBody) }));
}

export async function getEssay(id: string) {
  const e = await prisma.essay.findFirst({ where: { id, deletedAt: null } });
  if (!e) throw notFound('Redação');
  let feedback: EssayFeedback | null = null;
  try { feedback = e.feedbackJson ? (JSON.parse(e.feedbackJson) as EssayFeedback) : null; } catch { /* correção antiga/inválida */ }
  const { feedbackJson: _f, ...rest } = e;
  return { ...rest, words: wordCount(e.textBody), feedback };
}

export async function saveEssay(id: string | null, p: { title: string; textBody: string; writtenOn: string; minutes: number | null }) {
  if (id) {
    const cur = await prisma.essay.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw notFound('Redação');
    // Editar o texto invalida a correção anterior (as notas ficam, o status volta a rascunho só se o texto mudou).
    const changed = cur.textBody !== p.textBody;
    await prisma.essay.update({ where: { id }, data: { ...p, ...(changed && cur.status === 'CORRECTED' ? { status: 'DRAFT', c1: null, c2: null, c3: null, c4: null, c5: null, totalScore: null, feedbackJson: '' } : {}) } });
    return getEssay(id);
  }
  const e = await prisma.essay.create({ data: p });
  return getEssay(e.id);
}

export async function deleteEssay(id: string) {
  const e = await prisma.essay.findFirst({ where: { id, deletedAt: null } });
  if (!e) throw notFound('Redação');
  await prisma.essay.update({ where: { id }, data: { deletedAt: new Date() } });
}

/** Corrige pelas 5 competências do ENEM e grava as notas. */
export async function correctEssay(id: string, model: AiModel = 'sonnet', effort: AiEffort = 'high') {
  const e = await prisma.essay.findFirst({ where: { id, deletedAt: null } });
  if (!e) throw notFound('Redação');
  if (wordCount(e.textBody) < 40) throw new ApiError(400, 'Escreva a redação (ou cole o texto) antes de pedir a correção.');
  const prompt = `TEMA DA REDAÇÃO: ${e.title}\nPalavras: ${wordCount(e.textBody)} · Linhas estimadas (≈10 palavras por linha manuscrita): ${estimateLines(e.textBody)}${e.minutes ? ` · Tempo gasto: ${e.minutes} min` : ''}\n\nTEXTO DO ALUNO:\n"""\n${e.textBody.slice(0, 12000)}\n"""`;
  const res = await runClaude({ prompt, system: ESSAY_SYSTEM, model, effort, schema: ESSAY_SCHEMA, timeoutMs: 280_000 });
  const out = structuredOf<Partial<EssayFeedback>>(res);
  const comps = Array.isArray(out.competencias) ? out.competencias : [];
  const notas = [1, 2, 3, 4, 5].map((n) => snap(comps.find((c) => c.id === n)?.nota));
  if (comps.length < 5) throw new ApiError(502, 'A correção veio incompleta. Tente novamente.');
  const fb: EssayFeedback = {
    competencias: [1, 2, 3, 4, 5].map((n, i) => { const c = comps.find((x) => x.id === n); return { id: n, nota: notas[i], justificativa: String(c?.justificativa ?? ''), melhorar: String(c?.melhorar ?? '') }; }),
    alertas: Array.isArray(out.alertas) ? out.alertas.map(String).filter(Boolean).slice(0, 5) : [],
    erros: Array.isArray(out.erros) ? out.erros.slice(0, 8).map((x) => ({ trecho: String(x.trecho ?? ''), tipo: String(x.tipo ?? ''), sugestao: String(x.sugestao ?? '') })) : [],
    repertorio: String(out.repertorio ?? ''), resumo: String(out.resumo ?? ''), proposta: String(out.proposta ?? ''),
  };
  await prisma.essay.update({ where: { id }, data: { status: 'CORRECTED', c1: notas[0], c2: notas[1], c3: notas[2], c4: notas[3], c5: notas[4], totalScore: notas.reduce((a, b) => a + b, 0), feedbackJson: JSON.stringify(fb), model } });
  return getEssay(id);
}

// ---------- Repertório ----------
export const REPERTOIRE_KINDS = ['QUOTE', 'DATA', 'EVENT', 'WORK', 'OTHER'] as const;
export const listRepertoire = () => prisma.repertoire.findMany({ orderBy: { createdAt: 'desc' } });
export const saveRepertoire = (id: string | null, p: { kind: string; content: string; source: string; themes: string; notes: string }) =>
  id ? prisma.repertoire.update({ where: { id }, data: p }) : prisma.repertoire.create({ data: p });
export const deleteRepertoire = (id: string) => prisma.repertoire.delete({ where: { id } });
