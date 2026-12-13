export const DIFFICULTIES = [
  { value: 'EASY', label: 'Fácil' },
  { value: 'MEDIUM', label: 'Médio' },
  { value: 'HARD', label: 'Difícil' },
] as const;

export const OUTCOMES = [
  { value: 'CORRECT', label: 'Acertei' },
  { value: 'WRONG', label: 'Errei' },
  { value: 'UNSOLVED', label: 'Não consegui resolver' },
  { value: 'HELPED', label: 'Resolvi com ajuda' },
  { value: 'SLOW', label: 'Resolvi, mas demorei demais' },
] as const;

export const ERROR_REASONS = [
  { value: 'THEORY', label: 'Falta de conhecimento teórico' },
  { value: 'INTERPRETATION', label: 'Erro de interpretação' },
  { value: 'CALCULATION', label: 'Erro de cálculo' },
  { value: 'FORGOT_FORMULA', label: 'Esquecimento de fórmula' },
  { value: 'ATTENTION', label: 'Falta de atenção' },
  { value: 'UNKNOWN_TECHNIQUE', label: 'Não conhecia a técnica necessária' },
  { value: 'OTHER', label: 'Outro' },
] as const;

export const FORMULA_KINDS = [
  { value: 'FORMULA', label: 'Fórmula' },
  { value: 'MACETE', label: 'Macete' },
  { value: 'TECNICA', label: 'Técnica' },
] as const;

export const REVIEW_RATINGS = [
  { value: 'EASY', label: 'Fácil', hint: 'Lembrei praticamente tudo' },
  { value: 'OK', label: 'Razoável', hint: 'Lembrei parcialmente' },
  { value: 'HARD', label: 'Difícil', hint: 'Tive dificuldade para recordar' },
] as const;

export const SUBJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#84cc16', '#f59e0b', '#f97316', '#f43f5e', '#ec4899', '#a855f7', '#14b8a6', '#64748b'];

export const SUBJECT_ICONS = ['book-open', 'sigma', 'atom', 'flask-conical', 'dna', 'landmark', 'globe', 'languages', 'pen-line', 'calculator', 'microscope', 'music', 'palette', 'scale', 'brain', 'code', 'leaf', 'telescope'];

export const label = <T extends readonly { value: string; label: string }[]>(list: T, v: string | null | undefined) => list.find((x) => x.value === v)?.label ?? v ?? '—';

/** Resultados que contam como acerto / erro nas estatísticas. */
export function outcomeToCorrect(outcome: string | null | undefined): boolean | null {
  if (outcome === 'CORRECT' || outcome === 'SLOW') return true;
  if (outcome === 'WRONG' || outcome === 'UNSOLVED') return false;
  return null; // HELPED ou sem avaliação: não entra na taxa de acerto
}
