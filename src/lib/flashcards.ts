// Tipos, rótulos e regras compartilhadas (cliente + servidor) do módulo de Flashcards.
import { MATURE_DAYS } from './srs';

export type FcCategory = 'VOCAB' | 'THEORY';
export type FcStage = 'new' | 'learning' | 'mastered';
export type Rating = 1 | 2 | 3 | 4;
export type FcLevel = 'EASY' | 'MEDIUM' | 'HARD';

export const FC_CATEGORIES: FcCategory[] = ['VOCAB', 'THEORY'];
export const CATEGORY_NAME: Record<FcCategory, string> = { VOCAB: 'Vocabulário', THEORY: 'Conhecimentos teóricos' };
export const STAGE_LABEL: Record<FcStage, string> = { new: 'Novo', learning: 'Em aprendizagem', mastered: 'Dominado' };
export const LEVEL_LABEL: Record<FcLevel, string> = { EASY: 'Fácil', MEDIUM: 'Médio', HARD: 'Difícil' };
export const SOURCE_LABEL: Record<string, string> = { MANUAL: 'Manual', CLAUDE: 'Claude', IMPORT: 'Importado' };

/** Um cartão só é "dominado" com intervalo longo E histórico mínimo: um único "Fácil" nunca basta. */
export const MASTERED_MIN_REPS = 3;
export const HARD_MIN_LAPSES = 2;
export const HARD_DIFFICULTY = 7;

export const isMastered = (c: { state: string; intervalDays: number; reps: number }) => c.state === 'REVIEW' && c.intervalDays >= MATURE_DAYS && c.reps >= MASTERED_MIN_REPS;
/** Dificuldade recorrente: esquecido várias vezes ou dificuldade FSRS alta após revisões suficientes. */
export const isHardCard = (c: { lapses: number; difficulty: number; reps: number }) => c.lapses >= HARD_MIN_LAPSES || (c.reps >= 2 && c.difficulty >= HARD_DIFFICULTY);
export const stageOf = (c: { state: string; intervalDays: number; reps: number }): FcStage => (c.state === 'NEW' ? 'new' : isMastered(c) ? 'mastered' : 'learning');

export const RATING_META = {
  1: { label: 'Novamente', hint: 'Não lembrei ou errei', key: '1', cls: 'border-danger/40 bg-danger-soft text-danger hover:border-danger', bar: 'var(--danger)', chip: 'bg-danger-soft text-danger' },
  2: { label: 'Difícil', hint: 'Lembrei com bastante dificuldade', key: '2', cls: 'border-warn/40 bg-warn-soft text-warn hover:border-warn', bar: 'var(--warn)', chip: 'bg-warn-soft text-warn' },
  3: { label: 'Bom', hint: 'Lembrei corretamente', key: '3', cls: 'border-primary/40 bg-primary-soft text-primary hover:border-primary', bar: 'var(--primary)', chip: 'bg-primary-soft text-primary' },
  4: { label: 'Fácil', hint: 'Lembrei rápido e com segurança', key: '4', cls: 'border-success/40 bg-success-soft text-success hover:border-success', bar: 'var(--success)', chip: 'bg-success-soft text-success' },
} as const;

export type FcRef = { id: string; name: string; color?: string };

export type Flashcard = {
  id: string; category: FcCategory; front: string; back: string; meaning: string; context: string; example: string; synonyms: string; antonyms: string; notes: string;
  level: FcLevel | null; source: 'MANUAL' | 'CLAUDE' | 'IMPORT'; generationId: string | null;
  subjectId: string | null; topicId: string | null; subtopicId: string | null; lessonId: string | null; deckId: string | null;
  subject: FcRef | null; topic: { id: string; name: string } | null; subtopic: { id: string; name: string } | null; lesson: { id: string; title: string } | null; deck: FcRef | null; tags: string[];
  state: 'NEW' | 'LEARNING' | 'REVIEW' | 'RELEARNING'; stability: number; difficulty: number; step: number; reps: number; lapses: number; hardCount: number; easyCount: number;
  intervalDays: number; lastReviewAt: string | null; lastReviewDate: string | null; dueAt: string | null; dueDate: string | null; createdAt: string; updatedAt: string;
  stage: FcStage; pending: boolean; isNew: boolean; hard: boolean;
  previews?: Record<Rating, string>;
};

export type FcSummary = { pending: number; newCount: number; dueCount: number; overdue: number; vocabPending: number; theoryPending: number; mastered: number; hard: number; total: number; today: string };

export type FcDeck = { id: string; name: string; description: string; color: string; subjectId: string | null; topicId: string | null; lessonId: string | null; subject: FcRef | null; total: number; pending: number; mastered: number };

export type FcFilters = { category?: FcCategory; subjectId?: string; topicId?: string; lessonId?: string; deckId?: string; tag?: string; q?: string; status?: string; from?: string; to?: string };

export type FcDaily = { date: string; total: number; r1: number; r2: number; r3: number; r4: number; minutes: number; cumulative: number };
export type FcStats = {
  today: string; total: number; vocab: number; theory: number; reviewedCards: number; new: number; pending: number; pendingNew: number; due: number; overdue: number; learning: number; mastered: number; hard: number;
  reviewsToday: number; accuracy: number | null; goodRate: number | null; reviews30: number; minutes30: number;
  daily: FcDaily[]; forecast: { date: string; count: number }[];
  weekly: { week: string; total: number; accuracy: number | null }[];
  bySubject: { id: string | null; name: string; color: string; cards: number; reviews: number; accuracy: number | null; lapses: number }[];
  byCategory: { category: FcCategory; cards: number; reviews: number; accuracy: number | null }[];
  hardTopics: { name: string; subject: string; cards: number; lapses: number; accuracy: number | null }[];
};

export type FcSessionSummary = { id: string; scopeLabel: string; total: number; forgotten: number; hard: number; good: number; easy: number; durationMs: number; tally: Record<Rating, number> };

export type FcHistoryItem = { id: string; cardId: string; rating: number; reviewedAt: string; reviewedOn: string; stateBefore: string; stateAfter: string; elapsedDays: number; scheduledDays: number; scheduledMinutes: number; card: { id: string; front: string; category: FcCategory } };

export type GenCard = {
  id: string; front: string; back: string;
  context?: string; example?: string; synonyms?: string; antonyms?: string; notes?: string;
  topic?: string; lessonId?: string | null;
};
export type GenStatus = 'PREPARING' | 'GENERATING' | 'READY' | 'FAILED' | 'CANCELLED' | 'SAVED' | 'DISCARDED';
export type GenWarning = { topic: string; reason: string };
export type Generation = {
  id: string; status: GenStatus; category: FcCategory; requested: number; generated: number; instructions: string; topics: string[]; lessonIds: string[];
  subjectId: string | null; topicId: string | null; deckId: string | null; model: string; effort: string; cards: GenCard[]; warnings: GenWarning[]; error: string; savedCount: number;
  createdAt: string; phase?: string; active: boolean;
};

export const SESSION_SIZES = [5, 10, 20, 30, 50, 100];
export const GEN_COUNTS = [5, 10, 15, 20, 30, 40];
