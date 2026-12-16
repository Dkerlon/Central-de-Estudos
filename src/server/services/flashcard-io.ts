import { prisma } from '../db';
import { ApiError } from '../http';
import { flashcardSchema } from '../schemas';
import type { FcCategory } from '@/lib/flashcards';
import { createCard, findDuplicate, frontKeyOf } from './flashcards';
import { norm } from './common';

/** Exportação/importação de flashcards (JSON, CSV e vocabulário em lote) com detecção de duplicatas. */

const COLS = ['category', 'front', 'back', 'context', 'example', 'synonyms', 'antonyms', 'notes', 'level', 'source', 'subject', 'topic', 'subtopic', 'lesson', 'lessonId', 'deck', 'tags', 'createdAt'] as const;

async function rowsForExport() {
  const cards = await prisma.flashcard.findMany({ include: { subject: true, topic: true, subtopic: true, lesson: true, deck: true, tags: { include: { tag: true } } }, orderBy: { createdAt: 'asc' } });
  return cards.map((c) => ({
    category: c.category, front: c.front, back: c.back, context: c.context, example: c.example, synonyms: c.synonyms, antonyms: c.antonyms, notes: c.notes, level: c.level ?? '', source: c.source,
    subject: c.subject?.name ?? '', topic: c.topic?.name ?? '', subtopic: c.subtopic?.name ?? '', lesson: c.lesson?.title ?? '', lessonId: c.lessonId ?? '', deck: c.deck?.name ?? '', tags: c.tags.map((t) => t.tag.name), createdAt: c.createdAt.toISOString(),
  }));
}

export async function exportJson() {
  const rows = await rowsForExport();
  const decks = await prisma.deck.findMany({ include: { subject: true } });
  return { app: 'central-de-estudos', kind: 'flashcards', version: 1, exportedAt: new Date().toISOString(), decks: decks.map((d) => ({ name: d.name, description: d.description, color: d.color, subject: d.subject?.name ?? '' })), cards: rows };
}

function cell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportCsv() {
  const rows = await rowsForExport();
  return '﻿' + [COLS.join(','), ...rows.map((r) => COLS.map((c) => cell(c === 'tags' ? r.tags.join('|') : r[c])).join(','))].join('\r\n');
}

/** Parser de CSV (aspas, vírgulas/ponto e vírgula/tab dentro de campos, quebras de linha entre aspas). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', ';', '\t'].map((d) => ({ d, n: first.split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const out: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some((c) => c.trim())) out.push(row); row = []; }
    else f += ch;
  }
  row.push(f);
  if (row.some((c) => c.trim())) out.push(row);
  return out;
}

type Raw = { category?: string; front?: string; back?: string; context?: string; example?: string; synonyms?: string; antonyms?: string; notes?: string; level?: string; source?: string; subject?: string; topic?: string; subtopic?: string; lesson?: string; lessonId?: string; deck?: string; tags?: string[] | string };

const HEADER_ALIASES: Record<string, string> = {
  categoria: 'category', frente: 'front', palavra: 'front', pergunta: 'front', verso: 'back', significado: 'back', resposta: 'back', meaning: 'back', contexto: 'context', frase: 'context', exemplo: 'example',
  sinonimos: 'synonyms', antonimos: 'antonyms', observacoes: 'notes', nivel: 'level', origem: 'source', materia: 'subject', assunto: 'topic', subassunto: 'subtopic', aula: 'lesson', baralho: 'deck', etiquetas: 'tags', criada_em: 'createdAt',
};

function fromCsv(content: string): Raw[] {
  const t = parseCsv(content);
  if (t.length < 2) throw new ApiError(400, 'O CSV precisa de um cabeçalho e ao menos uma linha.');
  const head = t[0].map((h) => { const k = norm(h).trim().replace(/\s+/g, '_'); return HEADER_ALIASES[k] ?? k; });
  if (!head.includes('front') || !head.includes('back')) throw new ApiError(400, 'O CSV precisa das colunas "front" (frente) e "back" (verso).');
  return t.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])) as Raw);
}

function fromJson(content: string): Raw[] {
  let j: unknown;
  try { j = JSON.parse(content); } catch { throw new ApiError(400, 'JSON inválido.'); }
  const list = Array.isArray(j) ? j : (j as { cards?: unknown })?.cards;
  if (!Array.isArray(list)) throw new ApiError(400, 'O JSON precisa ser uma lista de cartões ou um objeto com "cards".');
  return list.filter((x) => x && typeof x === 'object') as Raw[];
}

/** Vocabulário em lote: uma palavra por linha — "palavra ; significado ; frase" (também aceita |, tab, " - " ou ":"). */
function fromLines(content: string): Raw[] {
  return content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const sep = ['\t', ';', '|', ' - ', ' – ', ' — ', ':'].find((s) => line.includes(s));
    const [front, back = '', ...rest] = sep ? line.split(sep).map((s) => s.trim()) : [line];
    return { front, back, context: rest.join(' ').trim() };
  });
}

export type ImportResult = {
  dryRun: boolean; total: number; created: number; decksCreated: number;
  duplicates: { front: string; reason: string }[]; invalid: { line: number; reason: string }[]; warnings: string[];
};

const asLevel = (v?: string) => { const u = (v ?? '').toUpperCase(); return u === 'EASY' || u === 'MEDIUM' || u === 'HARD' ? u : null; };

export async function importCards(i: { format: 'json' | 'csv' | 'lines'; content: string; category?: FcCategory; dryRun?: boolean; deckId?: string | null; subjectId?: string | null }): Promise<ImportResult> {
  const raws = i.format === 'json' ? fromJson(i.content) : i.format === 'csv' ? fromCsv(i.content) : fromLines(i.content);
  if (raws.length > 5000) throw new ApiError(400, 'Importe no máximo 5.000 cartões por vez.');
  const defaultCat: FcCategory = i.category ?? (i.format === 'lines' ? 'VOCAB' : 'THEORY');
  const subjects = await prisma.subject.findMany({ select: { id: true, name: true } });
  const topics = await prisma.topic.findMany({ select: { id: true, name: true, subjectId: true } });
  const lessons = await prisma.lesson.findMany({ where: { deletedAt: null }, select: { id: true, title: true } });
  const decks = await prisma.deck.findMany({ select: { id: true, name: true } });
  const deckByName = new Map(decks.map((d) => [norm(d.name).trim(), d.id]));
  const res: ImportResult = { dryRun: !!i.dryRun, total: raws.length, created: 0, decksCreated: 0, duplicates: [], invalid: [], warnings: [] };
  const unknown = new Set<string>();
  const seen = new Set<string>();

  for (let n = 0; n < raws.length; n++) {
    const r = raws[n];
    const line = n + (i.format === 'lines' ? 1 : 2);
    const category: FcCategory = String(r.category ?? '').toUpperCase() === 'VOCAB' || /^vocab/i.test(String(r.category ?? '')) ? 'VOCAB' : String(r.category ?? '').toUpperCase() === 'THEORY' || /^te[oó]r/i.test(String(r.category ?? '')) ? 'THEORY' : defaultCat;
    const subject = r.subject ? subjects.find((s) => norm(s.name).trim() === norm(r.subject).trim()) : undefined;
    if (r.subject && !subject) unknown.add(`matéria “${r.subject}”`);
    const subjectId = subject?.id ?? i.subjectId ?? null;
    const findTopic = (name?: string) => (name ? topics.find((t) => norm(t.name).trim() === norm(name).trim() && (!subject || t.subjectId === subject.id)) : undefined);
    const topic = findTopic(r.topic);
    const subtopic = findTopic(r.subtopic);
    if (r.topic && !topic) unknown.add(`assunto “${r.topic}”`);
    const lesson = (r.lessonId && lessons.find((l) => l.id === r.lessonId)) || (r.lesson ? lessons.find((l) => norm(l.title).trim() === norm(r.lesson).trim()) : undefined);
    if (r.lesson && !lesson) unknown.add(`aula “${r.lesson}”`);
    const tags = (Array.isArray(r.tags) ? r.tags : String(r.tags ?? '').split(/[|,]/)).map((t) => String(t).trim()).filter(Boolean);

    const parsed = flashcardSchema.safeParse({ category, front: r.front ?? '', back: r.back ?? '', context: r.context ?? '', example: r.example ?? '', synonyms: r.synonyms ?? '', antonyms: r.antonyms ?? '', notes: r.notes ?? '', level: asLevel(r.level), subjectId, topicId: topic?.id ?? null, subtopicId: subtopic?.id ?? null, lessonId: lesson?.id ?? null, deckId: i.deckId ?? null, tags });
    if (!parsed.success) { res.invalid.push({ line, reason: parsed.error.issues.map((x) => x.message).join('; ') }); continue; }
    const d = parsed.data;
    const key = frontKeyOf(d.front);
    const sig = `${d.category}|${key}|${d.category === 'THEORY' ? d.subjectId ?? '' : ''}`;
    if (seen.has(sig)) { res.duplicates.push({ front: d.front, reason: 'repetido no próprio arquivo' }); continue; }
    seen.add(sig);

    // baralho pelo nome (criado se ainda não existir) — só quando não foi escolhido um destino fixo
    let deckId = d.deckId;
    if (!deckId && r.deck?.trim()) {
      const k = norm(r.deck).trim();
      deckId = deckByName.get(k) ?? null;
      if (!deckId) {
        if (i.dryRun) res.decksCreated++;
        else { const nd = await prisma.deck.create({ data: { name: r.deck.trim(), subjectId } }); deckId = nd.id; deckByName.set(k, nd.id); res.decksCreated++; }
      }
    }
    if (await findDuplicate(d.category, key, d.subjectId)) { res.duplicates.push({ front: d.front, reason: 'já existe na sua coleção' }); continue; }
    if (i.dryRun) { res.created++; continue; }
    try {
      await createCard({ ...d, deckId }, '', { source: r.source === 'CLAUDE' || r.source === 'MANUAL' ? r.source : 'IMPORT' });
      res.created++;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) res.duplicates.push({ front: d.front, reason: 'já existe na sua coleção' });
      else res.invalid.push({ line, reason: (e as Error).message });
    }
  }
  if (unknown.size) res.warnings.push(`Não encontrados (importados sem esse vínculo): ${[...unknown].slice(0, 8).join(', ')}${unknown.size > 8 ? '…' : ''}.`);
  return res;
}
