export type SimuladoRow = {
  id: string; weekStart: string; weekEnd: string; scope: 'WEEK' | 'ALL'; title: string; status: 'GENERATING' | 'READY' | 'FAILED'; error: string;
  model: string; effort: string; total: number; done: number; lessonCount: number; createdAt: string;
  questionCount: number; answered: number; correct: number;
};
export type SimuladoFull = Omit<SimuladoRow, 'questionCount' | 'answered' | 'correct'> & {
  items: { position: number; id: string; title: string; difficulty: string; subject: { id: string; name: string; color: string; icon: string } | null; attempts: number; lastCorrect: boolean | null; lastTimeMs: number | null }[];
  answered: number; correct: number; bySubject: { name: string; total: number; answered: number; correct: number }[];
};
export const generating = (d?: { status: string } | { status: string }[] | null) => (Array.isArray(d) ? d.some((x) => x.status === 'GENERATING') : d?.status === 'GENERATING');
