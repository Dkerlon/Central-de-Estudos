import { z } from 'zod';
import { isValidYmd } from '@/lib/dates';

const id = z.string().min(1);
const optId = z.string().min(1).nullish().transform((v) => v || null);
const text = (max = 20000) => z.string().max(max).default('');
const optText = z.string().max(500).nullish().transform((v) => (v?.trim() ? v.trim() : null));
export const ymd = z.string().refine(isValidYmd, 'Data inválida (use AAAA-MM-DD).');

export const subjectSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.').default('#6366f1'),
  icon: z.string().max(40).default('book-open'),
});

export const topicSchema = z.object({
  subjectId: id,
  parentId: optId,
  name: z.string().trim().min(1, 'Informe o nome.').max(120),
});

export const tagSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),
});

const tagNames = z.array(z.string().trim().min(1).max(40)).max(30).default([]);

export const questionSchema = z
  .object({
    title: z.string().trim().min(1, 'Informe um título para identificar a questão.').max(200),
    subjectId: optId,
    topicId: optId,
    subtopicId: optId,
    source: optText,
    year: z.number().int().min(1900).max(2200).nullish().transform((v) => v ?? null),
    institution: optText,
    difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
    kind: z.enum(['OBJECTIVE', 'DISCURSIVE']).default('OBJECTIVE'),
    statementHtml: text(500000),
    options: z.array(z.object({ label: z.string().trim().min(1).max(4), text: z.string().max(5000).default('') })).max(12).default([]),
    correctOption: z.string().max(4).nullish().transform((v) => v || null),
    justification: text(100000),
    favorite: z.boolean().default(false),
    tags: tagNames,
    formulaIds: z.array(id).max(100).default([]),
  })
  .superRefine((q, ctx) => {
    if (q.kind === 'OBJECTIVE') {
      if (q.options.length < 2) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Questões objetivas precisam de ao menos 2 alternativas.' });
      const labels = q.options.map((o) => o.label.toUpperCase());
      if (new Set(labels).size !== labels.length) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Rótulos de alternativas repetidos.' });
      if (q.correctOption && !labels.includes(q.correctOption.toUpperCase())) ctx.addIssue({ code: 'custom', path: ['correctOption'], message: 'O gabarito deve ser uma das alternativas.' });
    }
  });
export type QuestionInput = z.infer<typeof questionSchema>;

export const formulaSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da fórmula ou técnica.').max(200),
  kind: z.enum(['FORMULA', 'MACETE', 'TECNICA']).default('FORMULA'),
  latex: z.string().max(5000).default(''),
  description: text(20000),
  whenToUse: text(20000),
  howToIdentify: text(20000),
  example: text(20000),
  exampleLatex: z.string().max(5000).default(''),
  notes: text(20000),
  isApproximation: z.boolean().default(false),
  subjectId: optId,
  topicId: optId,
  tags: tagNames,
  questionIds: z.array(id).max(1000).optional(),
  force: z.boolean().optional(),
});
export type FormulaInput = z.infer<typeof formulaSchema>;

export const attemptPatchSchema = z.object({
  solutionHtml: z.string().max(2_000_000).optional(),
  selectedOption: z.string().max(4).nullish(),
  difficultyNotes: z.string().max(20000).optional(),
  errorNote: z.string().max(20000).optional(),
  errorReason: z.enum(['THEORY', 'INTERPRETATION', 'CALCULATION', 'FORGOT_FORMULA', 'ATTENTION', 'UNKNOWN_TECHNIQUE', 'OTHER']).nullish(),
  outcome: z.enum(['CORRECT', 'WRONG', 'UNSOLVED', 'HELPED', 'SLOW']).nullish(),
  solveMode: z.enum(['NOTEBOOK', 'TEXT']).optional(),
});

export const attemptFinishSchema = attemptPatchSchema.extend({
  outcome: z.enum(['CORRECT', 'WRONG', 'UNSOLVED', 'HELPED', 'SLOW']).nullish(),
});

export const timerSchema = z.object({ action: z.enum(['start', 'pause', 'beat']) });

export const lessonSchema = z.object({
  title: z.string().trim().min(1, 'Informe o título da aula.').max(200),
  subjectId: optId,
  topicId: optId,
  subtopicId: optId,
  studiedOn: ymd,
  summaryHtml: text(500000),
  notesHtml: text(500000),
  keyConceptsHtml: text(200000),
  studyMinutes: z.number().int().min(0).max(24 * 60).nullish().transform((v) => v ?? null),
  tags: tagNames,
  formulaIds: z.array(id).max(100).default([]),
});
export type LessonInput = z.infer<typeof lessonSchema>;

export const reviewCompleteSchema = z.object({
  rating: z.enum(['EASY', 'OK', 'HARD'], { error: 'Escolha como foi a revisão.' }),
  recalledNotes: text(20000),
  difficultyNote: text(20000),
});

export const rescheduleSchema = z.object({ date: ymd });
export const rescheduleBatchSchema = z.object({
  ids: z.array(id).min(1, 'Selecione ao menos uma revisão.').max(500),
  date: ymd,
  perDay: z.number().int().min(0).max(100).default(0), // 0 = todas no mesmo dia
});

export const settingsSchema = z.record(z.string().max(60), z.string().max(200));

export const PAPERS = ['BLANK', 'LINED', 'GRID', 'DOTS'] as const;
export const notebookPageSchema = z.object({
  data: z.string().max(12_000_000).optional(),
  paper: z.enum(PAPERS).optional(),
});

/* ---------- Cronograma semanal ---------- */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido (use HH:MM).');
const studyStatus = z.enum(['PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED']);
const activityType = z.enum(['CLASS', 'CLASS_EXERCISES', 'EXERCISES', 'REVIEW', 'MOCK', 'ESSAY']);
const optInt = z.number().int().min(1).max(999).nullish().transform((v) => v ?? null);

export const weekSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome da semana.').max(80),
    number: optInt,
    total: optInt,
    startDate: ymd,
    endDate: ymd,
    notes: text(10000),
    reflection: text(20000),
  })
  .refine((w) => w.endDate >= w.startDate, { path: ['endDate'], message: 'A data final deve ser igual ou posterior à inicial.' })
  .refine((w) => (Date.parse(w.endDate) - Date.parse(w.startDate)) / 86400000 <= 20, { path: ['endDate'], message: 'O período de uma semana não deve passar de 21 dias.' });
export type WeekInput = z.infer<typeof weekSchema>;

export const studyItemSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1, 'Conteúdo sem título.').max(300),
  teacher: z.string().trim().max(120).default(''),
  notes: text(2000),
  status: studyStatus.default('PENDING'),
});

const sessionBase = z.object({
  date: ymd,
  startTime: hhmm,
  endTime: hhmm,
  subjectLabel: z.string().trim().min(1, 'Informe a matéria.').max(80),
  subjectId: optId,
  topicId: optId,
  teacher: z.string().trim().max(160).default(''),
  mainTopic: z.string().trim().max(200).default(''),
  activityType: activityType.default('CLASS'),
  notes: text(5000),
  isRecovery: z.boolean().default(false),
  items: z.array(studyItemSchema).max(300).default([]),
});
const timeOrder = { path: ['endTime'], message: 'O término deve ser depois do início.' };
export const sessionSchema = sessionBase.refine((s) => s.endTime > s.startTime, timeOrder);
export type SessionInput = z.infer<typeof sessionSchema>;
export const sessionCreateSchema = sessionBase.extend({ weekId: id }).refine((s) => s.endTime > s.startTime, timeOrder);

export const sessionStatusSchema = z.object({ status: studyStatus });
export const sessionLessonSchema = z.object({ lessonId: z.string().min(1).nullable() });
export const itemPatchSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  teacher: z.string().trim().max(120).optional(),
  notes: z.string().max(2000).optional(),
  status: studyStatus.optional(),
});
export const sessionMoveSchema = z.object({ weekId: id, date: ymd });

export const scheduleImportSchema = z.object({
  mode: z.enum(['create', 'append', 'replace']).default('create'),
  week: z.object({ name: z.string().trim().min(1).max(80), number: optInt, total: optInt, startDate: ymd, endDate: ymd, notes: text(10000) }),
  sessions: z.array(sessionBase.extend({ date: ymd }).refine((s) => s.endTime > s.startTime, timeOrder)).min(1, 'Nenhuma sessão para importar.').max(200),
});
export type ScheduleImportInput = z.infer<typeof scheduleImportSchema>;

/* ---------- Revisão de vocabulário ---------- */
const vocabText = (max: number) => z.string().trim().max(max).optional().default('');
export const vocabCardSchema = z.object({
  front: z.string().trim().min(1, 'Informe a palavra ou expressão.').max(200),
  meaning: z.string().trim().min(1, 'Informe o significado.').max(2000),
  example: vocabText(2000),
  synonyms: vocabText(500),
  antonyms: vocabText(500),
  notes: vocabText(3000),
});
export type VocabCardInput = z.infer<typeof vocabCardSchema>;
export const vocabReviewSchema = z.object({
  rating: z.number().int().min(1).max(4),
  expectedReps: z.number().int().min(0).optional(), // detecta envio duplicado/desatualizado
  durationMs: z.number().int().min(0).max(3_600_000).optional(),
});

/* ---------- Flashcards ---------- */
const fcText = (max: number) => z.string().trim().max(max).optional().default('');
export const flashcardSchema = z.object({
  category: z.enum(['VOCAB', 'THEORY']).default('THEORY'),
  front: z.string().trim().min(1, 'Preencha a frente do cartão.').max(2000),
  back: z.string().trim().min(1, 'Preencha o verso do cartão.').max(6000),
  context: fcText(2000),
  example: fcText(2000),
  synonyms: fcText(500),
  antonyms: fcText(500),
  notes: fcText(3000),
  level: z.enum(['EASY', 'MEDIUM', 'HARD']).nullish().transform((v) => v ?? null),
  subjectId: optId,
  topicId: optId,
  subtopicId: optId,
  lessonId: optId,
  deckId: optId,
  tags: tagNames,
});
export type FlashcardInput = z.infer<typeof flashcardSchema>;

export const deckSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do baralho.').max(120),
  description: z.string().trim().max(500).default(''),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.').default('#6366f1'),
  subjectId: optId,
  topicId: optId,
  lessonId: optId,
});
export type DeckInput = z.infer<typeof deckSchema>;

export const fcSessionSchema = z.object({
  mode: z.enum(['all', 'due', 'new', 'hard']).default('all'),
  category: z.enum(['VOCAB', 'THEORY']).nullish().transform((v) => v ?? undefined),
  subjectId: optId,
  topicId: optId,
  lessonId: optId,
  deckId: optId,
  limit: z.number().int().min(1).max(500).default(20),
});
export type FcSessionInput = z.infer<typeof fcSessionSchema>;

export const fcReviewSchema = vocabReviewSchema.extend({ sessionId: z.string().min(1).optional() });

export const fcGenerateSchema = z.object({
  category: z.enum(['VOCAB', 'THEORY']).default('THEORY'),
  count: z.number().int().min(1).max(40).default(10),
  instructions: z.string().trim().max(4000).default(''),
  topics: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  lessonIds: z.array(z.string().min(1)).max(30).default([]),
  subjectId: optId,
  topicId: optId,
  deckId: optId,
  model: z.enum(['haiku', 'sonnet', 'opus']).default('sonnet'),
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
});
export type FcGenerateInput = z.infer<typeof fcGenerateSchema>;

const genCard = z.object({
  id: z.string().min(1).max(60),
  front: z.string().trim().min(1).max(2000),
  back: z.string().trim().min(1).max(6000),
  context: fcText(2000), example: fcText(2000), synonyms: fcText(500), antonyms: fcText(500), notes: fcText(3000),
  topic: fcText(300),
  lessonId: z.string().nullish().transform((v) => v || null),
});
export const fcDraftSchema = z.object({ cards: z.array(genCard).max(80) });
export const fcApproveSchema = z.object({
  cards: z.array(genCard).min(1, 'Selecione ao menos um cartão.').max(80),
  deckId: optId,
  subjectId: optId,
  topicId: optId,
  tags: tagNames,
});
export const fcRegenSchema = z.object({ cardId: z.string().min(1), hint: z.string().trim().max(500).default('') });

export const fcImportSchema = z.object({
  format: z.enum(['json', 'csv', 'lines']),
  content: z.string().min(1, 'Cole ou envie o conteúdo para importar.').max(5_000_000),
  category: z.enum(['VOCAB', 'THEORY']).optional(), // padrão para linhas sem categoria
  dryRun: z.boolean().default(false),
  deckId: optId,
  subjectId: optId,
});

export const essaySchema = z.object({
  title: z.string().trim().min(1, 'Informe o tema da redação.').max(300),
  textBody: z.string().max(30000).default(''),
  writtenOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  minutes: z.number().int().min(1).max(600).nullish().transform((v) => v ?? null),
});

export const repSchema = z.object({
  kind: z.enum(['QUOTE', 'DATA', 'EVENT', 'WORK', 'OTHER']).default('OTHER'),
  content: z.string().trim().min(1, 'Escreva o repertório.').max(3000),
  source: z.string().trim().max(300).default(''),
  themes: z.string().trim().max(300).default(''),
  notes: z.string().trim().max(2000).default(''),
});
