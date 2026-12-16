import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db';
import { ApiError, notFound } from '../http';
import { cliAuth, cliStatus, runClaude, structuredOf, type AiEffort, type AiModel } from '../ai/claude';
import { FLASHCARD_SCHEMA, FLASHCARD_SYSTEM, TEST_SCHEMA, flashcardRules } from '../ai/flashcard-prompts';
import type { FcGenerateInput } from '../schemas';
import { stripHtml } from '@/lib/html';
import type { FcCategory, GenCard, GenWarning, Generation } from '@/lib/flashcards';
import { createCard, findDuplicate, frontKeyOf } from './flashcards';

/**
 * Geração de flashcards pelo Claude CLI (backend). Fluxo: PREPARING → GENERATING (em lotes, com progresso)
 * → READY (prévia; NADA é salvo como cartão) → SAVED após aprovação do usuário. Cancelável a qualquer momento.
 */

export const BATCH_SIZE = 8;
const MAX_MATERIAL_CHARS = 60_000;
const MAX_LESSONS = 30;
const FATAL = [401, 429, 503];

type Running = { ctrl: AbortController; phase: string };
const g = globalThis as unknown as { __fcGenRunning?: Map<string, Running>; __fcRegen?: Set<string> };
const running = (g.__fcGenRunning ??= new Map<string, Running>());
const regenerating = (g.__fcRegen ??= new Set<string>());

export type LessonCtx = { n: number; id: string; title: string; subject: string; subjectId: string | null; topicId: string | null; body: string };

/* --------------------------------- Material --------------------------------- */

/** O texto das aulas é DADO: neutraliza qualquer tentativa de fechar/abrir o delimitador do prompt. */
const sanitize = (t: string) => t.replace(/<\/?\s*material[^>]*>/gi, '[material]');

export async function loadLessons(opts: { lessonIds: string[]; subjectId?: string | null; topicId?: string | null }): Promise<LessonCtx[]> {
  const where = opts.lessonIds.length
    ? { id: { in: opts.lessonIds }, deletedAt: null }
    : { deletedAt: null, subjectId: opts.subjectId ?? undefined, ...(opts.topicId ? { OR: [{ topicId: opts.topicId }, { subtopicId: opts.topicId }] } : {}) };
  const rows = await prisma.lesson.findMany({ where, include: { subject: true }, orderBy: [{ studiedOn: 'desc' }, { createdAt: 'desc' }], take: opts.lessonIds.length ? MAX_LESSONS : 12 });
  if (opts.lessonIds.length && rows.length !== new Set(opts.lessonIds).size) throw new ApiError(400, 'Alguma aula selecionada não existe mais.');
  const per = Math.max(1500, Math.floor(MAX_MATERIAL_CHARS / Math.max(rows.length, 1)));
  return rows.map((l, i) => {
    const parts = [
      stripHtml(l.summaryHtml),
      l.keyConceptsHtml ? `Conceitos-chave: ${stripHtml(l.keyConceptsHtml)}` : '',
      l.notesHtml ? `Anotações do aluno: ${stripHtml(l.notesHtml)}` : '',
    ].filter(Boolean).join('\n');
    return { n: i + 1, id: l.id, title: l.title, subject: l.subject?.name ?? 'Geral', subjectId: l.subjectId, topicId: l.topicId, body: sanitize(parts).slice(0, per) };
  });
}

const materialOf = (lessons: LessonCtx[]) => lessons.map((l) => `### Aula ${l.n} — ${l.subject}: ${l.title}\n${l.body || '(sem resumo escrito)'}`).join('\n\n');

function batchPrompt(o: { category: FcCategory; lessons: LessonCtx[]; n: number; topics: string[]; instructions: string; previous: string[]; hint?: string; subjectName?: string; topicName?: string }) {
  return [
    `${o.subjectName ? `Matéria: ${o.subjectName}` : ''}${o.topicName ? ` · Assunto: ${o.topicName}` : ''}`.trim(),
    flashcardRules(o.category),
    `Gere ${o.n === 1 ? 'exatamente 1 cartão' : `até ${o.n} cartões`} neste lote${o.n === 1 ? '' : ' (menos, só se o material for insuficiente)'}, respeitando TODAS as regras de qualidade.`,
    o.topics.length ? `TÓPICOS SOLICITADOS (distribua os cartões entre eles; os já cobertos por cartões existentes recebem menos):\n${o.topics.map((t) => `- ${t}`).join('\n')}` : 'TÓPICOS: nenhum específico — escolha os pontos mais importantes e úteis para memorizar.',
    o.instructions ? `INSTRUÇÕES DO ESTUDANTE:\n${o.instructions}` : '',
    o.hint ? `AJUSTE PEDIDO PARA ESTE CARTÃO: ${o.hint}` : '',
    o.previous.length ? `JÁ GERADOS (não repita nem teste o mesmo ponto):\n${o.previous.map((p) => `- ${p}`).join('\n')}` : '',
    `<material>\n${materialOf(o.lessons)}\n</material>`,
  ].filter(Boolean).join('\n\n');
}

const aiCard = z.object({
  front: z.string().trim().min(1).max(2000),
  back: z.string().trim().min(1).max(6000),
  context: z.string().trim().max(2000).optional().default(''),
  example: z.string().trim().max(2000).optional().default(''),
  synonyms: z.string().trim().max(500).optional().default(''),
  topic: z.string().trim().max(300).optional().default(''),
  lesson: z.number().int().optional(),
});
const aiWarn = z.object({ topic: z.string().trim().min(1).max(300), reason: z.string().trim().max(600).default('') });

/** Valida o retorno do Claude contra o schema: descarta itens malformados em vez de confiar na saída. */
export function parseBatch(raw: unknown): { cards: z.infer<typeof aiCard>[]; insufficient: GenWarning[] } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as { cards?: unknown[]; insufficient?: unknown[] };
  const cards = (Array.isArray(o.cards) ? o.cards : []).flatMap((x) => { const p = aiCard.safeParse(x); return p.success ? [p.data] : []; });
  const insufficient = (Array.isArray(o.insufficient) ? o.insufficient : []).flatMap((x) => { const p = aiWarn.safeParse(x); return p.success ? [p.data] : []; });
  return { cards, insufficient };
}

/* ----------------------------------- DTO ----------------------------------- */

type GenRow = NonNullable<Awaited<ReturnType<typeof prisma.flashcardGeneration.findUnique>>>;
const parse = <T,>(s: string, d: T): T => { try { return JSON.parse(s) as T; } catch { return d; } };

function toDto(r: GenRow): Generation {
  const run = running.get(r.id);
  return {
    id: r.id, status: r.status as Generation['status'], category: r.category as FcCategory, requested: r.requested, generated: r.generated, instructions: r.instructions,
    topics: parse<string[]>(r.topicsJson, []), lessonIds: parse<string[]>(r.lessonIdsJson, []), subjectId: r.subjectId, topicId: r.topicId, deckId: r.deckId,
    model: r.model, effort: r.effort, cards: parse<GenCard[]>(r.resultJson, []), warnings: parse<GenWarning[]>(r.warningsJson, []), error: r.error, savedCount: r.savedCount,
    createdAt: r.createdAt.toISOString(), phase: run?.phase, active: !!run,
  };
}

/** Uma geração PREPARING/GENERATING que não está rodando neste processo ficou órfã (servidor reiniciado). */
async function reapOrphans() {
  const stuck = await prisma.flashcardGeneration.findMany({ where: { status: { in: ['PREPARING', 'GENERATING'] } }, select: { id: true, generated: true } });
  for (const s of stuck) {
    if (running.has(s.id)) continue;
    await prisma.flashcardGeneration.update({ where: { id: s.id }, data: { status: 'FAILED', error: 'A geração foi interrompida (o servidor foi reiniciado).', finishedAt: new Date() } });
  }
}

export async function getGeneration(id: string) {
  await reapOrphans();
  const r = await prisma.flashcardGeneration.findUnique({ where: { id } });
  if (!r) throw notFound('Geração');
  return toDto(r);
}

export async function listGenerations() {
  await reapOrphans();
  const rows = await prisma.flashcardGeneration.findMany({ where: { status: { in: ['PREPARING', 'GENERATING', 'READY', 'FAILED', 'CANCELLED'] }, createdAt: { gte: new Date(Date.now() - 7 * 86400000) } }, orderBy: { createdAt: 'desc' }, take: 10 });
  return rows.map(toDto);
}

/* --------------------------------- Geração --------------------------------- */

export async function startGeneration(input: FcGenerateInput) {
  await reapOrphans();
  if (running.size > 0) throw new ApiError(409, 'Já existe uma geração em andamento. Aguarde terminar ou cancele a atual.');
  if (!input.lessonIds.length && !input.subjectId) throw new ApiError(422, 'Selecione ao menos uma aula ou uma matéria como fonte dos cartões.');
  const st = await cliStatus();
  if (!st.available) throw new ApiError(503, 'Claude CLI não encontrado neste computador. Instale-o e faça login (comando "claude"), ou defina CLAUDE_BIN. Em Configurações → Claude CLI você pode verificar a instalação.');
  const lessons = await loadLessons({ lessonIds: input.lessonIds, subjectId: input.subjectId, topicId: input.topicId });
  if (!lessons.length) throw new ApiError(422, 'Nenhuma aula encontrada para a seleção. Registre aulas com resumo ou escolha outra fonte.');
  if (!lessons.some((l) => l.body.trim().length >= 30)) throw new ApiError(422, 'As aulas selecionadas não têm resumo suficiente. Escreva o resumo da aula antes de gerar cartões.');

  const row = await prisma.flashcardGeneration.create({
    data: {
      category: input.category, requested: input.count, instructions: input.instructions, topicsJson: JSON.stringify(input.topics),
      lessonIdsJson: JSON.stringify(lessons.map((l) => l.id)), subjectId: input.subjectId ?? lessons[0].subjectId, topicId: input.topicId ?? null, deckId: input.deckId ?? null, model: input.model, effort: input.effort,
    },
  });
  const ctrl = new AbortController();
  running.set(row.id, { ctrl, phase: 'Preparando o conteúdo das aulas…' });
  void execute(row.id, lessons, input, ctrl).finally(() => running.delete(row.id));
  return toDto(row);
}

async function execute(id: string, lessons: LessonCtx[], input: FcGenerateInput, ctrl: AbortController) {
  const setPhase = (p: string) => { const r = running.get(id); if (r) r.phase = p; };
  const cards: GenCard[] = [];
  const warnings: GenWarning[] = [];
  const seen = new Set<string>();
  let cost = 0;
  let ignored = 0;
  const save = (extra: Record<string, unknown> = {}) => prisma.flashcardGeneration.update({ where: { id }, data: { generated: cards.length, resultJson: JSON.stringify(cards), warningsJson: JSON.stringify(warnings), costUsd: cost, ...extra } });
  try {
    const subj = input.subjectId ? await prisma.subject.findUnique({ where: { id: input.subjectId }, select: { name: true } }) : null;
    const top = input.topicId ? await prisma.topic.findUnique({ where: { id: input.topicId }, select: { name: true } }) : null;
    await prisma.flashcardGeneration.update({ where: { id }, data: { status: 'GENERATING' } });
    const maxRounds = Math.ceil(input.count / BATCH_SIZE) + 2;
    let empty = 0;
    for (let round = 0; round < maxRounds && cards.length < input.count && empty < 2; round++) {
      if (ctrl.signal.aborted) throw new ApiError(499, 'Cancelado.');
      const n = Math.min(BATCH_SIZE, input.count - cards.length);
      setPhase(`Gerando cartões ${cards.length + 1}–${cards.length + n} de ${input.count}…`);
      const prompt = batchPrompt({ category: input.category, lessons, n, topics: input.topics, instructions: input.instructions, previous: cards.map((c) => c.front), subjectName: subj?.name, topicName: top?.name });
      let batch: ReturnType<typeof parseBatch> | null = null;
      for (let attempt = 0; attempt < 2 && !batch; attempt++) {
        try {
          const r = await runClaude({ prompt, system: FLASHCARD_SYSTEM, model: input.model as AiModel, effort: input.effort as AiEffort, schema: FLASHCARD_SCHEMA, signal: ctrl.signal, timeoutMs: 600_000 });
          cost += r.costUsd;
          batch = parseBatch(structuredOf<unknown>(r));
        } catch (e) {
          if (ctrl.signal.aborted) throw new ApiError(499, 'Cancelado.');
          if (e instanceof ApiError && (FATAL.includes(e.status) || attempt === 1)) throw e;
        }
      }
      let added = 0;
      for (const c of batch?.cards ?? []) {
        if (cards.length >= input.count) break;
        const key = frontKeyOf(c.front);
        if (seen.has(key)) { ignored++; continue; }
        const lessonN = c.lesson && lessons.find((l) => l.n === c.lesson) ? c.lesson : undefined;
        const lessonId = lessonN ? lessons.find((l) => l.n === lessonN)!.id : lessons.length === 1 ? lessons[0].id : null;
        const dupDb = await findDuplicate(input.category, key, input.subjectId ?? lessons.find((l) => l.id === lessonId)?.subjectId ?? null);
        seen.add(key);
        if (dupDb) { ignored++; continue; }
        cards.push({ id: randomUUID(), front: c.front, back: c.back, context: c.context, example: c.example, synonyms: c.synonyms, topic: c.topic, lessonId });
        added++;
      }
      for (const w of batch?.insufficient ?? []) if (!warnings.some((x) => x.topic.toLowerCase() === w.topic.toLowerCase())) warnings.push(w);
      empty = added ? 0 : empty + 1;
      await save();
    }
    if (cards.length < input.count && cards.length > 0) warnings.push({ topic: 'Quantidade', reason: `Foram gerados ${cards.length} de ${input.count} cartões pedidos${warnings.length ? ' — o material não sustenta mais cartões sem inventar conteúdo' : ''}.` });
    if (ignored) warnings.push({ topic: 'Duplicados', reason: `${ignored} cartão(ões) repetido(s) ou já existente(s) foram ignorados.` });
    if (!cards.length) {
      const why = warnings.map((w) => `${w.topic}: ${w.reason}`).join(' ');
      await save({ status: 'FAILED', error: why ? `O Claude não gerou cartões. ${why}` : 'O Claude não devolveu cartões válidos. Tente novamente ou ajuste as instruções.', finishedAt: new Date() });
    } else {
      await save({ status: 'READY', finishedAt: new Date() });
    }
  } catch (e) {
    const cancelled = ctrl.signal.aborted || (e instanceof ApiError && e.status === 499);
    await save({ status: cancelled ? 'CANCELLED' : 'FAILED', error: cancelled ? '' : ((e as Error).message || 'Falha inesperada.').slice(0, 500), finishedAt: new Date() }).catch(() => undefined);
  }
}

export async function cancelGeneration(id: string) {
  const run = running.get(id);
  if (run) { run.ctrl.abort(); return getGeneration(id); }
  return getGeneration(id);
}

/** Descartar: cancela se ainda estiver rodando; nada da prévia vira cartão. */
export async function discardGeneration(id: string) {
  const r = await prisma.flashcardGeneration.findUnique({ where: { id } });
  if (!r) throw notFound('Geração');
  running.get(id)?.ctrl.abort();
  if (r.status === 'SAVED') throw new ApiError(409, 'Esta geração já foi salva.');
  await prisma.flashcardGeneration.update({ where: { id }, data: { status: 'DISCARDED', finishedAt: new Date() } });
}

const EDITABLE = ['READY', 'FAILED', 'CANCELLED'];

/** Guarda as edições da prévia (sem criar cartões). */
export async function saveDraft(id: string, cards: GenCard[]) {
  const r = await prisma.flashcardGeneration.findUnique({ where: { id } });
  if (!r) throw notFound('Geração');
  if (!EDITABLE.includes(r.status)) throw new ApiError(409, 'Esta geração não pode mais ser editada.');
  await prisma.flashcardGeneration.update({ where: { id }, data: { resultJson: JSON.stringify(cards), generated: cards.length } });
  return { ok: true };
}

/** Regenera UM cartão da prévia, mantendo os demais e evitando repetir o que já existe. */
export async function regenerateCard(id: string, cardId: string, hint: string) {
  const r = await prisma.flashcardGeneration.findUnique({ where: { id } });
  if (!r) throw notFound('Geração');
  if (!EDITABLE.includes(r.status)) throw new ApiError(409, 'Esta geração não pode mais ser alterada.');
  const cards = parse<GenCard[]>(r.resultJson, []);
  const idx = cards.findIndex((c) => c.id === cardId);
  if (idx < 0) throw notFound('Cartão da prévia');
  if (regenerating.has(cardId)) throw new ApiError(409, 'Este cartão já está sendo regenerado.');
  const st = await cliStatus();
  if (!st.available) throw new ApiError(503, 'Claude CLI não encontrado neste computador.');
  regenerating.add(cardId);
  try {
    const lessons = await loadLessons({ lessonIds: parse<string[]>(r.lessonIdsJson, []), subjectId: r.subjectId, topicId: r.topicId });
    const old = cards[idx];
    const topics = old.topic ? [old.topic] : parse<string[]>(r.topicsJson, []);
    const prompt = batchPrompt({ category: r.category as FcCategory, lessons, n: 1, topics, instructions: r.instructions, previous: cards.map((c) => c.front), hint: hint || `Escreva um cartão diferente de “${old.front}”, sobre o mesmo ponto ou outro relevante.` });
    const res = await runClaude({ prompt, system: FLASHCARD_SYSTEM, model: r.model as AiModel, effort: r.effort as AiEffort, schema: FLASHCARD_SCHEMA, timeoutMs: 300_000 });
    const nc = parseBatch(structuredOf<unknown>(res)).cards[0];
    if (!nc) throw new ApiError(502, 'O Claude não devolveu um cartão válido. Tente novamente.');
    const lessonId = nc.lesson && lessons.find((l) => l.n === nc.lesson) ? lessons.find((l) => l.n === nc.lesson)!.id : old.lessonId ?? null;
    const next: GenCard = { id: old.id, front: nc.front, back: nc.back, context: nc.context, example: nc.example, synonyms: nc.synonyms, topic: nc.topic || old.topic, lessonId };
    // relê o registro: o usuário pode ter editado outros cartões enquanto o Claude respondia
    const fresh = await prisma.flashcardGeneration.findUnique({ where: { id } });
    const list = parse<GenCard[]>(fresh?.resultJson ?? '[]', cards);
    const at = list.findIndex((c) => c.id === cardId);
    if (at >= 0) list[at] = next;
    await prisma.flashcardGeneration.update({ where: { id }, data: { resultJson: JSON.stringify(list), costUsd: { increment: res.costUsd } } });
    return next;
  } finally {
    regenerating.delete(cardId);
  }
}

/**
 * Aprovação: SÓ AQUI os cartões são gravados. A troca atômica de status (READY → SAVED) impede que um duplo clique
 * ou duas abas gravem a mesma geração duas vezes; cartões repetidos são ignorados e informados.
 */
export async function approveGeneration(id: string, input: { cards: GenCard[]; deckId?: string | null; subjectId?: string | null; topicId?: string | null; tags: string[] }, today: string) {
  const r = await prisma.flashcardGeneration.findUnique({ where: { id } });
  if (!r) throw notFound('Geração');
  if (r.status === 'SAVED') throw new ApiError(409, 'Esta geração já foi salva. Os cartões estão na sua coleção.');
  if (!EDITABLE.includes(r.status)) throw new ApiError(409, r.status === 'DISCARDED' ? 'Esta geração foi descartada.' : 'A geração ainda está em andamento.');
  const claim = await prisma.flashcardGeneration.updateMany({ where: { id, status: r.status }, data: { status: 'SAVED' } });
  if (claim.count === 0) throw new ApiError(409, 'Esta geração já está sendo salva.');

  const lessonIds = new Set(parse<string[]>(r.lessonIdsJson, []));
  const category = r.category as FcCategory;
  const deckId = input.deckId ?? r.deckId ?? null;
  const subjectId = input.subjectId ?? r.subjectId ?? null;
  const topicId = input.topicId ?? r.topicId ?? null;
  const saved: string[] = [];
  const skipped: { front: string; reason: string }[] = [];
  for (const c of input.cards) {
    try {
      const lessonId = c.lessonId && lessonIds.has(c.lessonId) ? c.lessonId : null;
      const card = await createCard(
        { category, front: c.front, back: c.back, context: c.context ?? '', example: c.example ?? '', synonyms: c.synonyms ?? '', antonyms: c.antonyms ?? '', notes: c.notes ?? '', level: null, subjectId, topicId, subtopicId: null, lessonId, deckId, tags: input.tags },
        today,
        { source: 'CLAUDE', generationId: id },
      );
      saved.push(card.id);
    } catch (e) {
      skipped.push({ front: c.front, reason: e instanceof ApiError ? e.message : 'Erro ao salvar.' });
    }
  }
  if (!saved.length) {
    await prisma.flashcardGeneration.update({ where: { id }, data: { status: r.status } });
    throw new ApiError(409, `Nenhum cartão foi salvo. ${skipped[0]?.reason ?? ''}`.trim(), { skipped });
  }
  await prisma.flashcardGeneration.update({ where: { id }, data: { savedCount: saved.length, finishedAt: new Date() } });
  return { saved: saved.length, skipped, ids: saved };
}

/* ------------------------------ Diagnóstico do CLI ------------------------------ */

/** Verificação rápida (sem gastar tokens): instalado? logado? */
export async function claudeCheck() {
  const st = await cliStatus();
  if (!st.available) return { installed: false, version: '', loggedIn: false, method: '', error: st.error ?? 'Claude CLI não encontrado.', hint: 'Instale o Claude Code (https://claude.com/claude-code) e execute "claude" uma vez para entrar. Se estiver em outra pasta, defina a variável CLAUDE_BIN.' };
  const au = await cliAuth();
  return { installed: true, version: st.version, loggedIn: au.loggedIn, method: au.method, error: au.error ?? '', hint: au.loggedIn ? '' : 'Abra um terminal e execute "claude" para entrar com sua conta. Depois volte e verifique de novo.' };
}

/** Geração de teste real e mínima (consome poucos tokens). */
export async function claudeTest() {
  const t0 = Date.now();
  const r = await runClaude({ prompt: 'Responda ok=true e word="flashcard".', system: 'Responda somente no formato JSON pedido.', model: 'haiku', effort: 'low', schema: TEST_SCHEMA, timeoutMs: 90_000 });
  const o = structuredOf<{ ok?: boolean }>(r);
  return { ok: o.ok === true, ms: Date.now() - t0, costUsd: r.costUsd };
}
