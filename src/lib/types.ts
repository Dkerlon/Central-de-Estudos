export type SubjectLite = { id: string; name: string; color: string; icon?: string } | null;
export type TagLite = { id: string; name: string; color: string };
export type TopicNode = { id: string; subjectId: string; parentId: string | null; name: string; position: number };
export type SubjectFull = { id: string; name: string; color: string; icon: string; topics: TopicNode[]; _count: { questions: number; lessons: number; formulas: number } };

export type QuestionStats = { attempts: number; inProgress: number; hits: number; misses: number; rate: number | null; avgMs: number | null; bestMs: number | null; lastAttemptAt: string | null; lastCorrect: boolean | null };
export type QuestionListItem = {
  id: string; title: string; subject: SubjectLite; topic: { id: string; name: string } | null; subtopic: { id: string; name: string } | null;
  source: string | null; year: number | null; institution: string | null; difficulty: string; kind: string; favorite: boolean; isDemo: boolean;
  createdAt: string; tags: TagLite[]; formulaCount: number; excerpt: string; stats: QuestionStats;
};

export type FormulaItem = {
  id: string; name: string; kind: string; latex: string; description: string; whenToUse: string; howToIdentify: string; example: string; exampleLatex: string; notes: string;
  isApproximation: boolean; subjectId: string | null; topicId: string | null; subject: SubjectLite; topic: { id: string; name: string } | null;
  tags: TagLite[]; questions: { id: string; title: string }[]; questionCount: number;
};

export type Attempt = {
  id: string; questionId: string; number: number; status: string; startedAt: string; finishedAt: string | null; elapsedMs: number; runningSince: string | null;
  selectedOption: string | null; outcome: string | null; isCorrect: boolean | null; errorReason: string | null; errorNote: string; difficultyNotes: string; solutionHtml: string; solveMode: 'NOTEBOOK' | 'TEXT'; serverNow?: number;
};

export type QuestionDetail = {
  id: string; title: string; subjectId: string | null; topicId: string | null; subtopicId: string | null; subject: SubjectLite; topic: { id: string; name: string } | null; subtopic: { id: string; name: string } | null;
  source: string | null; year: number | null; institution: string | null; difficulty: string; kind: string; statementHtml: string; correctOption: string | null; justification: string; favorite: boolean; isDemo: boolean;
  options: { id: string; label: string; text: string }[]; tags: TagLite[]; formulas: FormulaItem[]; attempts: Attempt[]; stats: QuestionStats; createdAt: string;
};

export type ReviewItem = {
  id: string; lessonId: string; stage: 'D1' | 'D7' | 'D30'; originalDate: string; scheduledDate: string; status: string; effectiveStatus: 'PENDING' | 'DONE' | 'OVERDUE' | 'RESCHEDULED';
  completedAt: string | null; completedOn: string | null; recalledNotes: string; difficultyNote: string; rating: string | null; rescheduleCount: number;
  lesson: { id: string; title: string; studiedOn: string; subject: SubjectLite; topic: { id: string; name: string } | null };
};

export type LessonDetail = {
  id: string; title: string; subjectId: string | null; topicId: string | null; subtopicId: string | null; subject: SubjectLite; topic: { id: string; name: string } | null; subtopic: { id: string; name: string } | null;
  studiedOn: string; summaryHtml: string; notesHtml: string; keyConceptsHtml: string; studyMinutes: number | null; isDemo: boolean; tags: TagLite[]; formulas: FormulaItem[];
  reviews: { id: string; stage: string; originalDate: string; scheduledDate: string; status: string; rating: string | null; completedOn: string | null }[];
};
