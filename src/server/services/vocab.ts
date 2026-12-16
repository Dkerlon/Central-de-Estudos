import type { VocabCardInput } from '../schemas';
import type { Ymd } from '@/lib/dates';
import * as fc from './flashcards';

/**
 * Compatibilidade com o módulo de vocabulário original: agora é só a visão "categoria VOCAB" do
 * módulo unificado de Flashcards (mesmos dados, mesmo FSRS, mesmo histórico).
 */
export { frontKeyOf, reviewCard, listHistory } from './flashcards';

const toInput = (d: VocabCardInput, keep?: Awaited<ReturnType<typeof fc.getCard>>) => ({
  category: 'VOCAB' as const,
  front: d.front,
  back: d.meaning,
  context: keep?.context ?? '',
  example: d.example,
  synonyms: d.synonyms,
  antonyms: d.antonyms,
  notes: d.notes,
  level: (keep?.level as 'EASY' | 'MEDIUM' | 'HARD' | null | undefined) ?? null,
  subjectId: keep?.subjectId ?? null,
  topicId: keep?.topicId ?? null,
  subtopicId: keep?.subtopicId ?? null,
  lessonId: keep?.lessonId ?? null,
  deckId: keep?.deckId ?? null,
  tags: keep?.tags ?? [],
});

export const createCard = (d: VocabCardInput, today: Ymd = '') => fc.createCard(toInput(d), today);

/** Edita só o conteúdo: estado de aprendizagem, relações e histórico de revisões permanecem intactos. */
export async function updateCard(id: string, d: VocabCardInput, today: Ymd = '') {
  const cur = await fc.getCard(id, today);
  return fc.updateCard(id, toInput(d, cur), today);
}

export const deleteCard = fc.deleteCard;

export async function listCards(f: { q?: string; filter?: string }, now: Date, today: Ymd) {
  return (await fc.listCards({ category: 'VOCAB', q: f.q, status: f.filter }, now, today)).items;
}

export async function getSession(max: number, now: Date, today: Ymd) {
  const queue = await fc.buildQueue({ category: 'VOCAB' }, now, today);
  const cap = Math.max(1, Math.min(500, max));
  return { total: queue.length, cards: queue.slice(0, cap).map((r) => fc.shape(r, now, today, true)) };
}

/** Resumo leve para o botão flutuante e o menu: quantos cards de vocabulário aguardam revisão agora. */
export async function getSummary(now: Date, today: Ymd) {
  const s = await fc.getSummary(now, today, 'VOCAB');
  return { pending: s.pending, newCount: s.newCount, dueCount: s.dueCount, today };
}

export const getStats = (now: Date, today: Ymd) => fc.getStats(now, today, 'VOCAB');
