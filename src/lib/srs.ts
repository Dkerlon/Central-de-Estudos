/**
 * Repetição espaçada — versão simplificada e autocontida do FSRS (Free Spaced Repetition
 * Scheduler, o algoritmo moderno do Anki), baseada no FSRS-4.5.
 *
 * Funções PURAS: não acessam banco, relógio, DOM nem rede. O tempo entra como parâmetro
 * (`now` e `today`), o que torna tudo determinístico e testável.
 *
 * ## Modelo de memória
 * Cada card guarda duas variáveis aprendidas a partir das avaliações:
 *  - **Estabilidade (S)**: nº de dias para a chance de lembrar cair de 100% para 90%.
 *    Quanto maior, mais espaçadas as revisões.
 *  - **Dificuldade (D)**: de 1 (fácil) a 10 (difícil). Sobe quando você erra, desce quando acerta
 *    com folga; tende a voltar suavemente para um valor-base (evita "inferno de dificuldade").
 *
 * A chance de lembrar após `t` dias é a curva de esquecimento `R(t, S) = (1 + F·t/S)^-0.5`.
 * O próximo intervalo é o tempo necessário para R cair até a retenção desejada (90%).
 *
 * ## Avaliações (rótulos do app → nota FSRS)
 *  1 Difícil (Again) · 2 Médio (Hard) · 3 Bom (Good) · 4 Fácil (Easy)
 *
 * ## Estados
 *  - NEW        — nunca revisado.
 *  - LEARNING   — em passos curtos (minutos) até "graduar".
 *  - REVIEW     — memorizado; intervalos em dias, crescentes.
 *  - RELEARNING — esqueceu um card de REVIEW; volta por um passo curto e depois reinicia o crescimento.
 *
 * ## Regras de desempenho acumulado
 *  - Errar (Difícil) em REVIEW reduz fortemente a estabilidade (função de D, S e R) e conta uma lapso.
 *  - Acertar aumenta S em proporção a: (11 − D), de S^-w9 (ganhos menores quando S já é alto) e de
 *    (1 − R) (revisar "no limite" rende mais que revisar cedo demais).
 *  - Médio aplica penalidade; Fácil aplica bônus. Garante-se Médio < Bom < Fácil em dias.
 *  - Intervalo máximo configurável (padrão 365 dias — o ENEM nunca está além de um ano).
 */

import { addDays, diffDays, type Ymd } from './dates';

export type Rating = 1 | 2 | 3 | 4;
export type CardState = 'NEW' | 'LEARNING' | 'REVIEW' | 'RELEARNING';

export const RATING_LABEL: Record<Rating, string> = { 1: 'Difícil', 2: 'Médio', 3: 'Bom', 4: 'Fácil' };
export const RATINGS: Rating[] = [1, 2, 3, 4];

/** Pesos padrão do FSRS-4.5 (treinados em milhões de revisões reais). */
export const DEFAULT_WEIGHTS = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755] as const;

export type SrsParams = {
  w: readonly number[];
  /** Probabilidade-alvo de lembrar no dia da revisão. */
  requestRetention: number;
  maxIntervalDays: number;
  /** Passos de aprendizagem de cards novos, em minutos. */
  learningSteps: readonly number[];
  /** Passos de reaprendizagem após um lapso, em minutos. */
  relearningSteps: readonly number[];
};

export const DEFAULT_PARAMS: SrsParams = { w: DEFAULT_WEIGHTS, requestRetention: 0.9, maxIntervalDays: 365, learningSteps: [1, 10], relearningSteps: [10] };

/** Parte do card que o algoritmo precisa conhecer (e que é persistida). */
export type SrsCard = {
  state: CardState;
  stability: number; // dias (0 enquanto NEW)
  difficulty: number; // 1..10 (0 enquanto NEW)
  step: number; // índice do passo atual em LEARNING/RELEARNING
  reps: number;
  lapses: number;
  lastReviewAt: Date | null;
  lastReviewDate: Ymd | null; // dia local da última revisão
};

export type Schedule = {
  card: SrsCard;
  /** Instante exato em que o card volta (relevante para passos em minutos). */
  dueAt: Date;
  /** Dia local em que o card volta. */
  dueDate: Ymd;
  /** Intervalo em dias (0 enquanto o card estiver em passos de minutos). */
  intervalDays: number;
  /** Para quantos minutos foi agendado (0 quando o card já graduou para dias). */
  intervalMinutes: number;
  /** Chance estimada de lembrar no momento da revisão (null para cards novos). */
  retrievability: number | null;
  /** Dias entre a revisão anterior e esta. */
  elapsedDays: number;
};

export const newSrsCard = (): SrsCard => ({ state: 'NEW', stability: 0, difficulty: 0, step: 0, reps: 0, lapses: 0, lastReviewAt: null, lastReviewDate: null });

const DECAY = -0.5;
const FACTOR = 19 / 81; // garante R(S, S) = 0.9
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const MIN_STABILITY = 0.1;

/** Chance de lembrar depois de `elapsedDays` dias para um card com estabilidade `s`. */
export function retrievability(elapsedDays: number, s: number): number {
  if (s <= 0) return 0;
  return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / s, DECAY);
}

/** Intervalo (dias, fracionário) para a chance de lembrar cair até `retention`. */
export function intervalFor(s: number, retention: number): number {
  return (s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
}

const initStability = (g: Rating, w: readonly number[]) => Math.max(MIN_STABILITY, w[g - 1]);
const initDifficulty = (g: Rating, w: readonly number[]) => clamp(w[4] - (g - 3) * w[5], 1, 10);

function nextDifficulty(d: number, g: Rating, w: readonly number[]): number {
  const target = w[4] - (4 - 3) * w[5]; // dificuldade inicial de "Fácil": âncora da reversão à média
  const raw = d - w[6] * (g - 3);
  return clamp(w[7] * target + (1 - w[7]) * raw, 1, 10);
}

function stabilityAfterSuccess(s: number, d: number, r: number, g: Rating, w: readonly number[]): number {
  const hardPenalty = g === 2 ? w[15] : 1;
  const easyBonus = g === 4 ? w[16] : 1;
  const gain = Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) * hardPenalty * easyBonus;
  return s * (1 + gain);
}

function stabilityAfterLapse(s: number, d: number, r: number, w: readonly number[]): number {
  const v = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r));
  return clamp(v, MIN_STABILITY, s); // nunca maior que a estabilidade anterior
}

const addMinutes = (d: Date, min: number) => new Date(d.getTime() + min * 60000);

/** Intervalos candidatos (inteiros, em dias) para Médio, Bom e Fácil — ordenados e limitados. */
function reviewIntervals(c: SrsCard, d: number, r: number, p: SrsParams) {
  const days = (g: Rating) => intervalFor(stabilityAfterSuccess(c.stability, d, r, g, p.w), p.requestRetention);
  const max = p.maxIntervalDays;
  const hard = clamp(Math.round(days(2)), 1, max);
  const good = clamp(Math.max(Math.round(days(3)), hard + 1), 1, max);
  const easy = clamp(Math.max(Math.round(days(4)), good + 1), 1, max);
  return { 2: hard, 3: good, 4: easy } as Record<2 | 3 | 4, number>;
}

/**
 * Aplica uma avaliação e devolve o novo estado do card e a próxima data de revisão.
 * @param now   instante da revisão
 * @param today dia local da revisão (YYYY-MM-DD) — evita depender do fuso do servidor
 */
export function schedule(card: SrsCard, rating: Rating, now: Date, today: Ymd, params: SrsParams = DEFAULT_PARAMS): Schedule {
  const p = params;
  const elapsedDays = card.lastReviewDate ? Math.max(0, diffDays(today, card.lastReviewDate)) : 0;
  const base: SrsCard = { ...card, reps: card.reps + 1, lastReviewAt: now, lastReviewDate: today };

  const inMinutes = (c: SrsCard, minutes: number, r: number | null): Schedule => ({ card: c, dueAt: addMinutes(now, minutes), dueDate: today, intervalDays: 0, intervalMinutes: minutes, retrievability: r, elapsedDays });
  const inDays = (c: SrsCard, days: number, r: number | null): Schedule => ({ card: c, dueAt: addMinutes(now, days * 1440), dueDate: addDays(today, days), intervalDays: days, intervalMinutes: 0, retrievability: r, elapsedDays });

  /* ---------- NEW e LEARNING: passos curtos até graduar ---------- */
  if (card.state === 'NEW' || card.state === 'LEARNING') {
    const first = card.state === 'NEW';
    let c: SrsCard = first
      ? { ...base, state: 'LEARNING', stability: initStability(rating, p.w), difficulty: initDifficulty(rating, p.w), step: 0 }
      : { ...base, difficulty: nextDifficulty(card.difficulty, rating, p.w) };
    const steps = p.learningSteps;
    const graduate = (c0: SrsCard, easy: boolean): Schedule => {
      // Estabilidade inicial coerente com o desempenho no aprendizado (Fácil parte da estabilidade de "Fácil").
      const s = easy ? Math.max(c0.stability, initStability(4, p.w)) : Math.max(c0.stability, initStability(3, p.w));
      const cg: SrsCard = { ...c0, state: 'REVIEW', stability: s, step: 0 };
      const days = clamp(Math.round(intervalFor(s, p.requestRetention)), easy ? 2 : 1, p.maxIntervalDays);
      return inDays(cg, days, null);
    };
    if (rating === 4) return graduate(c, true);
    if (rating === 1) { c = { ...c, step: 0 }; return inMinutes(c, steps[0] ?? 1, null); }
    if (rating === 2) {
      // Médio: repete o passo atual (no primeiro, tempo intermediário entre os dois primeiros).
      const cur = steps[c.step] ?? steps[0] ?? 1;
      const m = c.step === 0 && steps.length > 1 ? Math.round((steps[0] + steps[1]) / 2) : cur;
      return inMinutes(c, m, null);
    }
    // Bom: avança o passo; ao terminar os passos, gradua.
    const nextStep = c.step + 1;
    if (nextStep >= steps.length) return graduate(c, false);
    c = { ...c, step: nextStep };
    return inMinutes(c, steps[nextStep], null);
  }

  /* ---------- RELEARNING: reaprendendo após um lapso ---------- */
  if (card.state === 'RELEARNING') {
    const steps = p.relearningSteps;
    if (rating === 1) return inMinutes({ ...base, step: 0 }, steps[0] ?? 10, null);
    if (rating === 2) return inMinutes({ ...base }, Math.max(1, Math.round((steps[card.step] ?? steps[0] ?? 10) / 2)), null);
    // Bom/Fácil: volta a REVIEW com intervalo da estabilidade já reduzida pelo lapso (mín. 1 dia; Fácil +1).
    const cg: SrsCard = { ...base, state: 'REVIEW', step: 0 };
    const days = clamp(Math.round(intervalFor(cg.stability, p.requestRetention)) + (rating === 4 ? 1 : 0), 1, p.maxIntervalDays);
    return inDays(cg, days, null);
  }

  /* ---------- REVIEW ---------- */
  const r = retrievability(elapsedDays, card.stability);
  const d = nextDifficulty(card.difficulty, rating, p.w);
  if (rating === 1) {
    const s = stabilityAfterLapse(card.stability, card.difficulty, r, p.w);
    return inMinutes({ ...base, state: 'RELEARNING', stability: s, difficulty: d, step: 0, lapses: card.lapses + 1 }, p.relearningSteps[0] ?? 10, r);
  }
  const days = reviewIntervals(card, card.difficulty, r, p)[rating];
  const s = stabilityAfterSuccess(card.stability, card.difficulty, r, rating, p.w);
  return inDays({ ...base, stability: s, difficulty: d }, days, r);
}

/** Pré-visualiza o intervalo de cada resposta (usado para rotular os botões). */
export function previewAll(card: SrsCard, now: Date, today: Ymd, params: SrsParams = DEFAULT_PARAMS): Record<Rating, Schedule> {
  return { 1: schedule(card, 1, now, today, params), 2: schedule(card, 2, now, today, params), 3: schedule(card, 3, now, today, params), 4: schedule(card, 4, now, today, params) };
}

/** Texto curto para um intervalo: "10 min", "1 dia", "3 meses". */
export function formatInterval(s: Pick<Schedule, 'intervalDays' | 'intervalMinutes'>): string {
  if (s.intervalDays === 0) return `${Math.max(1, s.intervalMinutes)} min`;
  const d = s.intervalDays;
  if (d < 30) return d === 1 ? '1 dia' : `${d} dias`;
  if (d < 365) { const m = Math.round(d / 30); return m === 1 ? '1 mês' : `${m} meses`; }
  return '1 ano';
}

/**
 * O card está pendente?
 *  - cards em minutos (LEARNING/RELEARNING): pendentes quando o instante já passou;
 *  - cards em dias (REVIEW): pendentes quando o dia de revisão chegou (qualquer horário de hoje);
 *  - NEW: sempre disponíveis.
 */
export function isDue(card: { state: CardState; dueAt: Date | null; dueDate: Ymd | null }, now: Date, today: Ymd): boolean {
  if (card.state === 'NEW') return true;
  if (card.state === 'REVIEW') return !!card.dueDate && card.dueDate <= today;
  return !!card.dueAt && card.dueAt.getTime() <= now.getTime();
}

/** "Consolidado": REVIEW com intervalo ≥ 21 dias (critério de "maduro" do Anki). */
export const MATURE_DAYS = 21;
