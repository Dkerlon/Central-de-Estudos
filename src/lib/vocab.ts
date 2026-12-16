// Resumo usado pelo botão flutuante de vocabulário. O restante do módulo vive em src/lib/flashcards.ts.
export type VocabSummary = { pending: number; newCount: number; dueCount: number; today: string };

export const FAB_MINUTES = [5, 15, 30, 60, 120];
export const SESSION_SIZES = [5, 10, 20, 30, 50, 100];
