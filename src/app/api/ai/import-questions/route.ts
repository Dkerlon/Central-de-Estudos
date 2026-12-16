import { z } from 'zod';
import { body, handler, json } from '@/server/http';
import { parseEffort, parseModel } from '@/server/ai/claude';
import { extractQuestions, saveImported } from '@/server/services/ai-import';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const extractSchema = z.object({
  files: z.array(z.object({ name: z.string().max(200), base64: z.string().max(60_000_000) })).max(12).default([]),
  text: z.string().max(80000).default(''),
  model: z.string().optional(),
  effort: z.string().optional(),
});

/** Lê o material e devolve as questões para conferência (não grava). */
export const POST = handler(async (req) => {
  const d = await body(req, extractSchema);
  return json(await extractQuestions({ files: d.files, text: d.text, model: parseModel(d.model, 'sonnet'), effort: parseEffort(d.effort, 'medium') }));
});

const item = z.object({
  title: z.string().min(1).max(200), subjectId: z.string().nullable(), subjectName: z.string().default(''), topicId: z.string().nullable(), topicName: z.string().default(''),
  source: z.string().max(200).default(''), institution: z.string().max(200).default(''), year: z.number().int().nullable(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']), kind: z.enum(['OBJECTIVE', 'DISCURSIVE']),
  context: z.string().max(100000).default(''), statement: z.string().min(1).max(100000), options: z.array(z.string().max(5000)).max(12), correct: z.string().max(4).default(''),
  gabarito: z.enum(['fornecido', 'resolvido']).default('resolvido'), justification: z.string().max(100000).default(''), avisos: z.array(z.string()).default([]),
});

/** Grava as questões confirmadas. */
export const PUT = handler(async (req) => {
  const d = await body(req, z.object({ questions: z.array(item).min(1).max(100) }));
  return json(await saveImported(d.questions), 201);
});
