import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { stripHtml } from '@/lib/html';
import { runClaude, structuredOf, type AiEffort, type AiModel } from '../ai/claude';
import { IMPROVE_LESSON_SCHEMA, IMPROVE_LESSON_SYSTEM, IMPROVE_SCHEMA, IMPROVE_SYSTEM } from '../ai/prompts';
import { htmlToMarkdown } from '@/lib/html-to-md';
import { richTextToHtml } from '@/lib/rich-text';

export const IMPROVE_FIELDS = { recalledNotes: 'O que o aluno lembrou da aula (escrito antes de reler)', difficultyNote: 'Dificuldades que o aluno sentiu na revisão' } as const;
export type ImproveField = keyof typeof IMPROVE_FIELDS;

export type Improved = { improved: string; warnings: string[]; model: AiModel; costUsd: number };

/** Reorganiza as anotações da revisão sem trocar a voz do aluno. Não grava nada: devolve uma proposta. */
export async function improveReviewText(reviewId: string, field: ImproveField, text: string, model: AiModel = 'sonnet', effort: AiEffort = 'low'): Promise<Improved> {
  const draft = text.trim();
  if (draft.length < 3) throw new ApiError(400, 'Escreva algo antes de pedir para o Claude melhorar.');
  const r = await prisma.review.findFirst({ where: { id: reviewId, lesson: { deletedAt: null } }, include: { lesson: { include: { subject: true } } } });
  if (!r) throw notFound('Revisão');
  const summary = stripHtml(r.lesson.summaryHtml).slice(0, 6000);
  const concepts = stripHtml(r.lesson.keyConceptsHtml).slice(0, 2000);
  const prompt = [
    `Aula: ${r.lesson.title} (${r.lesson.subject?.name ?? 'sem matéria'})`,
    `Campo: ${IMPROVE_FIELDS[field]}`,
    `RESUMO DA AULA (referência para os avisos):\n${summary || '(sem resumo)'}${concepts ? `\nConceitos-chave: ${concepts}` : ''}`,
    `ANOTAÇÃO DO ALUNO (reorganize esta):\n"""\n${draft.slice(0, 8000)}\n"""`,
  ].join('\n\n');
  const res = await runClaude({ prompt, system: IMPROVE_SYSTEM, model, effort, schema: IMPROVE_SCHEMA, timeoutMs: 180_000 });
  const out = structuredOf<{ improved?: unknown; warnings?: unknown }>(res);
  const improved = typeof out.improved === 'string' ? out.improved.trim() : '';
  if (!improved) throw new ApiError(502, 'O Claude não devolveu um texto. Tente novamente.');
  const warnings = Array.isArray(out.warnings) ? out.warnings.filter((w): w is string => typeof w === 'string' && !!w.trim()).slice(0, 3) : [];
  return { improved, warnings, model, costUsd: res.costUsd };
}

/** Salva as anotações de uma revisão em qualquer estado (inclusive concluída). */
export async function updateReviewNotes(id: string, p: { recalledNotes?: string; difficultyNote?: string }) {
  const r = await prisma.review.findFirst({ where: { id, lesson: { deletedAt: null } } });
  if (!r) throw notFound('Revisão');
  return prisma.review.update({ where: { id }, data: { ...(p.recalledNotes !== undefined ? { recalledNotes: p.recalledNotes } : {}), ...(p.difficultyNote !== undefined ? { difficultyNote: p.difficultyNote } : {}) } });
}

export const LESSON_FIELDS = { summaryHtml: 'Resumo da aula', notesHtml: 'Anotações da aula', keyConceptsHtml: 'Fórmulas e conceitos-chave da aula' } as const;
export type LessonField = keyof typeof LESSON_FIELDS;

export type ImprovedLesson = { html: string; changes: string[]; warnings: string[]; model: AiModel; costUsd: number };

/** Propõe uma versão melhorada de um campo da aula (resumo, anotações ou conceitos). Não grava nada. */
export async function improveLessonField(lessonId: string, field: LessonField, model: AiModel = 'sonnet', effort: AiEffort = 'low'): Promise<ImprovedLesson> {
  const l = await prisma.lesson.findFirst({ where: { id: lessonId, deletedAt: null }, include: { subject: true } });
  if (!l) throw notFound('Aula');
  const original = htmlToMarkdown(l[field]);
  if (original.length < 10) throw new ApiError(400, 'Este campo está vazio ou muito curto para melhorar.');
  const context = field === 'summaryHtml' ? '' : `\n\nRESUMO DA AULA (só referência, não reescreva):\n${htmlToMarkdown(l.summaryHtml).slice(0, 4000)}`;
  const prompt = `Aula: ${l.title} (${l.subject?.name ?? 'sem matéria'})\nCampo a melhorar: ${LESSON_FIELDS[field]}${context}\n\nTEXTO ORIGINAL:\n"""\n${original.slice(0, 24000)}\n"""`;
  const res = await runClaude({ prompt, system: IMPROVE_LESSON_SYSTEM, model, effort, schema: IMPROVE_LESSON_SCHEMA, timeoutMs: 240_000 });
  const out = structuredOf<{ improved?: unknown; mudancas?: unknown; warnings?: unknown }>(res);
  const improved = typeof out.improved === 'string' ? out.improved.trim() : '';
  if (!improved) throw new ApiError(502, 'O Claude não devolveu um texto. Tente novamente.');
  const list = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((w): w is string => typeof w === 'string' && !!w.trim()).slice(0, n) : []);
  return { html: richTextToHtml(improved), changes: list(out.mudancas, 5), warnings: list(out.warnings, 3), model, costUsd: res.costUsd };
}

/** Grava um único campo de conteúdo da aula (usado ao aceitar uma sugestão ou desfazer). */
export async function updateLessonField(lessonId: string, field: LessonField, html: string) {
  const r = await prisma.lesson.updateMany({ where: { id: lessonId, deletedAt: null }, data: { [field]: html } });
  if (!r.count) throw notFound('Aula');
  return { ok: true };
}
