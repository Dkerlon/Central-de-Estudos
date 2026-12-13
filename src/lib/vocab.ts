// Tipos e rótulos do módulo de vocabulário usados no cliente.
export type VocabCategory = 'new' | 'learning' | 'mastered';

export type VocabCard = {
  id: string; front: string; meaning: string; example: string; synonyms: string; antonyms: string; notes: string;
  state: 'NEW' | 'LEARNING' | 'REVIEW' | 'RELEARNING'; stability: number; difficulty: number; step: number; reps: number; lapses: number;
  hardCount: number; easyCount: number; intervalDays: number; lastReviewAt: string | null; lastReviewDate: string | null; dueAt: string | null; dueDate: string | null;
  createdAt: string; updatedAt: string; category: VocabCategory; pending: boolean; isNew: boolean;
  previews?: Record<1 | 2 | 3 | 4, string>;
};

export type VocabSummary = { pending: number; newCount: number; dueCount: number; today: string };

export type VocabStats = {
  today: string; total: number; new: number; pending: number; pendingNew: number; learning: number; mastered: number; reviewsToday: number;
  accuracy: number | null; goodRate: number | null; reviews30: number;
  daily: { date: string; total: number; r1: number; r2: number; r3: number; r4: number }[];
  forecast: { date: string; count: number }[];
};

export type VocabHistoryItem = {
  id: string; cardId: string; rating: number; reviewedAt: string; reviewedOn: string; stateBefore: string; stateAfter: string; elapsedDays: number;
  scheduledDays: number; scheduledMinutes: number; card: { id: string; front: string };
};

export const RATING_META = {
  1: { label: 'Difícil', hint: 'Não consegui lembrar', key: '1', cls: 'border-danger/40 bg-danger-soft text-danger hover:border-danger', bar: 'var(--danger)', chip: 'bg-danger-soft text-danger' },
  2: { label: 'Médio', hint: 'Lembrei parcialmente', key: '2', cls: 'border-warn/40 bg-warn-soft text-warn hover:border-warn', bar: 'var(--warn)', chip: 'bg-warn-soft text-warn' },
  3: { label: 'Bom', hint: 'Lembrei com algum esforço', key: '3', cls: 'border-primary/40 bg-primary-soft text-primary hover:border-primary', bar: 'var(--primary)', chip: 'bg-primary-soft text-primary' },
  4: { label: 'Fácil', hint: 'Lembrei na hora', key: '4', cls: 'border-success/40 bg-success-soft text-success hover:border-success', bar: 'var(--success)', chip: 'bg-success-soft text-success' },
} as const;

export const CATEGORY_LABEL: Record<VocabCategory, string> = { new: 'Novo', learning: 'Em aprendizagem', mastered: 'Consolidado' };

export const FAB_MINUTES = [5, 15, 30, 60, 120];
export const SESSION_SIZES = [5, 10, 20, 30, 50, 100];
