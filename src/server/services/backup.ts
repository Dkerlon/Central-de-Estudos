import { prisma } from '../db';
import { ApiError } from '../http';
import { readStored, removeStored, saveFile, filePath } from '../storage';
import fs from 'node:fs/promises';

// Ordem de dependência (pais antes dos filhos). dateFields: convertidos de/para ISO.
type TableDef = { key: string; model: string; dates: string[] };
const TABLES: TableDef[] = [
  { key: 'subjects', model: 'subject', dates: ['createdAt', 'updatedAt'] },
  { key: 'topics', model: 'topic', dates: ['createdAt'] },
  { key: 'tags', model: 'tag', dates: ['createdAt'] },
  { key: 'questions', model: 'question', dates: ['createdAt', 'updatedAt', 'deletedAt'] },
  { key: 'questionOptions', model: 'questionOption', dates: [] },
  { key: 'questionTags', model: 'questionTag', dates: [] },
  { key: 'simulados', model: 'simulado', dates: ['createdAt', 'updatedAt'] },
  { key: 'simuladoQuestions', model: 'simuladoQuestion', dates: [] },
  { key: 'formulas', model: 'formula', dates: ['createdAt', 'updatedAt', 'deletedAt'] },
  { key: 'questionFormulas', model: 'questionFormula', dates: ['createdAt'] },
  { key: 'formulaTags', model: 'formulaTag', dates: [] },
  { key: 'attempts', model: 'attempt', dates: ['startedAt', 'finishedAt', 'runningSince', 'lastBeatAt', 'createdAt', 'updatedAt'] },
  { key: 'notebookPages', model: 'notebookPage', dates: ['createdAt', 'updatedAt'] },
  { key: 'timerSegments', model: 'timerSegment', dates: ['startedAt', 'endedAt'] },
  { key: 'lessons', model: 'lesson', dates: ['createdAt', 'updatedAt', 'deletedAt'] },
  { key: 'lessonFormulas', model: 'lessonFormula', dates: [] },
  { key: 'lessonTags', model: 'lessonTag', dates: [] },
  { key: 'reviews', model: 'review', dates: ['completedAt', 'createdAt', 'updatedAt'] },
  { key: 'studyWeeks', model: 'studyWeek', dates: ['createdAt', 'updatedAt'] },
  { key: 'studySessions', model: 'studySession', dates: ['movedAt', 'completedAt', 'createdAt', 'updatedAt'] },
  { key: 'studyItems', model: 'studyItem', dates: ['completedAt', 'createdAt', 'updatedAt'] },
  { key: 'attachments', model: 'attachment', dates: ['createdAt'] },
  { key: 'notifications', model: 'notification', dates: ['createdAt'] },
  // Flashcards (módulo unificado). As chaves 'vocabCards'/'vocabReviews' são mantidas para ler backups antigos.
  { key: 'decks', model: 'deck', dates: ['createdAt', 'updatedAt'] },
  { key: 'flashcardGenerations', model: 'flashcardGeneration', dates: ['createdAt', 'updatedAt', 'finishedAt'] },
  { key: 'vocabCards', model: 'flashcard', dates: ['lastReviewAt', 'dueAt', 'createdAt', 'updatedAt'] },
  { key: 'flashcardTags', model: 'flashcardTag', dates: [] },
  { key: 'flashcardSessions', model: 'flashcardSession', dates: ['startedAt', 'finishedAt'] },
  { key: 'vocabReviews', model: 'flashcardReview', dates: ['reviewedAt'] },
  { key: 'essays', model: 'essay', dates: ['deletedAt', 'createdAt', 'updatedAt'] },
  { key: 'repertoires', model: 'repertoire', dates: ['createdAt', 'updatedAt'] },
  { key: 'weeklyReports', model: 'weeklyReport', dates: ['createdAt', 'updatedAt'] },
  { key: 'preferences', model: 'preference', dates: [] },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const m = (name: string): any => (prisma as any)[name];

export const BACKUP_VERSION = 1;

export async function exportBackup(includeFiles = true) {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t.key] = await m(t.model).findMany();
  const files: { storedName: string; base64: string }[] = [];
  if (includeFiles) {
    for (const a of data.attachments as { storedName: string }[]) {
      try {
        files.push({ storedName: a.storedName, base64: (await readStored(a.storedName)).toString('base64') });
      } catch {
        /* arquivo ausente: o registro é mantido, o arquivo não */
      }
    }
  }
  return { app: 'central-de-estudos', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data, files };
}

type Backup = { app?: string; version?: number; data?: Record<string, Record<string, unknown>[]>; files?: { storedName: string; base64: string }[] };

function revive(rows: Record<string, unknown>[], dates: string[]) {
  return rows.map((r) => {
    const o = { ...r };
    for (const d of dates) if (typeof o[d] === 'string') o[d] = new Date(o[d] as string);
    return o;
  });
}

/** Backups anteriores ao módulo de Flashcards guardavam o verso do vocabulário em `meaning`. */
function legacyCard(r: Record<string, unknown>) {
  if (r.back !== undefined || r.meaning === undefined) return r;
  const { meaning, ...rest } = r;
  return { ...rest, back: meaning };
}

/** Sessões de origem antes das cópias (autorreferência originSessionId). */
function byOrigin(rows: Record<string, unknown>[]) {
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  const depth = (r: Record<string, unknown>): number => { let d = 0; let c: Record<string, unknown> | undefined = r; while (c?.originSessionId && d < 50) { c = byId.get(c.originSessionId as string); d++; } return d; };
  return [...rows].sort((a, b) => depth(a) - depth(b));
}

/** Substitui TODOS os dados atuais pelo conteúdo do backup, em uma transação (tudo ou nada). */
export async function restoreBackup(b: Backup) {
  if (!b || b.app !== 'central-de-estudos' || !b.data) throw new ApiError(400, 'Arquivo de backup inválido.');
  if ((b.version ?? 0) > BACKUP_VERSION) throw new ApiError(400, 'Backup criado por uma versão mais nova do aplicativo.');
  for (const t of TABLES) if (b.data[t.key] && !Array.isArray(b.data[t.key])) throw new ApiError(400, `Backup corrompido na tabela ${t.key}.`);

  const oldFiles = (await prisma.attachment.findMany({ select: { storedName: true } })).map((a) => a.storedName);

  // Hierarquia de assuntos: pais antes dos filhos.
  const topics = [...(b.data.topics ?? [])];
  const byId = new Map(topics.map((t) => [t.id as string, t]));
  const depth = (t: Record<string, unknown>): number => { let d = 0; let c: Record<string, unknown> | undefined = t; while (c?.parentId && d < 50) { c = byId.get(c.parentId as string); d++; } return d; };
  topics.sort((a, c) => depth(a) - depth(c));

  await prisma.$transaction(
    async (tx) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mm = (name: string): any => (tx as any)[name];
      for (const t of [...TABLES].reverse()) await mm(t.model).deleteMany();
      for (const t of TABLES) {
        const rows = t.key === 'topics' ? topics : t.key === 'studySessions' ? byOrigin(b.data![t.key] ?? []) : t.key === 'vocabCards' ? (b.data![t.key] ?? []).map(legacyCard) : b.data![t.key] ?? [];
        if (rows.length) await mm(t.model).createMany({ data: revive(rows, t.dates) });
      }
    },
    { timeout: 120000, maxWait: 20000 },
  );

  // Arquivos: grava os do backup e remove os antigos que não existem mais.
  const keep = new Set<string>();
  for (const f of b.files ?? []) {
    const dest = filePath(f.storedName);
    await fs.mkdir(dest.replace(/[\\/][^\\/]+$/, ''), { recursive: true });
    await fs.writeFile(dest, Buffer.from(f.base64, 'base64'));
    keep.add(f.storedName);
  }
  for (const n of oldFiles) if (!keep.has(n)) await removeStored(n);
  const counts: Record<string, number> = {};
  for (const t of TABLES) counts[t.key] = (b.data[t.key] ?? []).length;
  return counts;
}

export { saveFile };

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n');
}

export async function csvFor(entity: string) {
  switch (entity) {
    case 'questoes': {
      const rows = await prisma.question.findMany({ where: { deletedAt: null }, include: { subject: true, topic: true, subtopic: true, tags: { include: { tag: true } } } });
      return toCsv(rows.map((r) => ({ id: r.id, titulo: r.title, materia: r.subject?.name, assunto: r.topic?.name, subassunto: r.subtopic?.name, fonte: r.source, ano: r.year, banca: r.institution, dificuldade: r.difficulty, tipo: r.kind, gabarito: r.correctOption, favorita: r.favorite, etiquetas: r.tags.map((t) => t.tag.name).join('|'), criada_em: r.createdAt })));
    }
    case 'tentativas': {
      const rows = await prisma.attempt.findMany({ include: { question: { select: { title: true } } }, orderBy: { startedAt: 'asc' } });
      return toCsv(rows.map((r) => ({ id: r.id, questao: r.question.title, numero: r.number, status: r.status, resultado: r.outcome, acertou: r.isCorrect, resposta: r.selectedOption, tempo_segundos: Math.round(r.elapsedMs / 1000), motivo_erro: r.errorReason, observacao_erro: r.errorNote, iniciada_em: r.startedAt, finalizada_em: r.finishedAt })));
    }
    case 'formulas': {
      const rows = await prisma.formula.findMany({ where: { deletedAt: null }, include: { subject: true } });
      return toCsv(rows.map((r) => ({ id: r.id, nome: r.name, tipo: r.kind, latex: r.latex, materia: r.subject?.name, aproximacao: r.isApproximation, descricao: r.description, quando_usar: r.whenToUse, como_identificar: r.howToIdentify, exemplo: r.example, observacoes: r.notes })));
    }
    case 'aulas': {
      const rows = await prisma.lesson.findMany({ where: { deletedAt: null }, include: { subject: true } });
      return toCsv(rows.map((r) => ({ id: r.id, titulo: r.title, materia: r.subject?.name, estudada_em: r.studiedOn, minutos: r.studyMinutes })));
    }
    case 'revisoes': {
      const rows = await prisma.review.findMany({ include: { lesson: { select: { title: true } } }, orderBy: { scheduledDate: 'asc' } });
      return toCsv(rows.map((r) => ({ id: r.id, aula: r.lesson.title, etapa: r.stage, data_original: r.originalDate, data_programada: r.scheduledDate, status: r.status, concluida_em: r.completedOn, avaliacao: r.rating })));
    }
    default:
      throw new ApiError(400, 'Entidade desconhecida para exportação.');
  }
}
