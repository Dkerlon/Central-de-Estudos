import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prisma } from '../db';
import { ApiError } from '../http';
import { norm } from './common';
import { createQuestion } from './questions';
import { questionSchema } from '../schemas';
import { runClaude, structuredOf, type AiEffort, type AiModel } from '../ai/claude';
import { IMPORT_QUESTIONS_SCHEMA, IMPORT_QUESTIONS_SYSTEM } from '../ai/prompts';
import { richTextToHtml } from '@/lib/rich-text';

const LETTERS = 'ABCDEFGHIJKL';
const ALLOWED = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt', '.md']);

export type ImportFile = { name: string; base64: string };
export type ImportedQuestion = {
  title: string; subjectId: string | null; subjectName: string; topicId: string | null; topicName: string;
  source: string; institution: string; year: number | null; difficulty: 'EASY' | 'MEDIUM' | 'HARD'; kind: 'OBJECTIVE' | 'DISCURSIVE';
  context: string; statement: string; options: string[]; correct: string; gabarito: 'fornecido' | 'resolvido'; justification: string; avisos: string[];
};

type Raw = Partial<Record<keyof ImportedQuestion | "subject" | "topic", unknown>>;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Lê fotos/PDFs/texto e devolve questões estruturadas. Não grava nada: o aluno confere antes. */
export async function extractQuestions(o: { files?: ImportFile[]; text?: string; model?: AiModel; effort?: AiEffort }) {
  const files = o.files ?? [];
  const text = (o.text ?? '').trim();
  if (!files.length && text.length < 20) throw new ApiError(400, 'Envie uma foto, um PDF ou cole o texto das questões.');
  if (files.length > 12) throw new ApiError(400, 'No máximo 12 arquivos por vez.');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'central-import-'));
  try {
    const paths = files.map((f, i) => {
      const ext = path.extname(f.name).toLowerCase();
      if (!ALLOWED.has(ext)) throw new ApiError(400, `Formato não aceito: ${f.name}. Use imagem, PDF ou texto.`);
      const p = path.join(dir, `arquivo-${i + 1}${ext}`);
      fs.writeFileSync(p, Buffer.from(f.base64, 'base64'));
      return p;
    });
    const subjects = await prisma.subject.findMany({ orderBy: { position: 'asc' }, include: { topics: { where: { parentId: null }, select: { id: true, name: true } } } });
    const catalog = subjects.map((s) => `- ${s.name}: ${s.topics.map((t) => t.name).join('; ') || '(sem assuntos)'}`).join('\n');
    const prompt = [
      paths.length ? `Abra e leia estes arquivos com a ferramenta Read (um por vez):\n${paths.map((p) => `- ${p}`).join('\n')}` : '',
      text ? `TEXTO COLADO PELO ALUNO:\n"""\n${text.slice(0, 60000)}\n"""` : '',
      `MATÉRIAS E ASSUNTOS DISPONÍVEIS (use estes nomes):\n${catalog}`,
    ].filter(Boolean).join('\n\n');
    const res = await runClaude({ prompt, system: IMPORT_QUESTIONS_SYSTEM, model: o.model ?? 'sonnet', effort: o.effort ?? 'medium', schema: IMPORT_QUESTIONS_SCHEMA, files: paths, timeoutMs: 290_000 });
    const out = structuredOf<{ questions?: Raw[]; avisos?: unknown }>(res);
    const subjByName = new Map(subjects.map((s) => [norm(s.name), s]));
    const questions: ImportedQuestion[] = [];
    for (const r of Array.isArray(out.questions) ? out.questions : []) {
      const statement = str(r.statement);
      if (!statement) continue;
      const options = Array.isArray(r.options) ? (r.options as unknown[]).map(str).filter(Boolean).slice(0, 12) : [];
      const kind = str(r.kind).toUpperCase() === 'DISCURSIVE' || options.length < 2 ? 'DISCURSIVE' : 'OBJECTIVE';
      const correct = str(r.correct).toUpperCase().slice(0, 1);
      const subj = subjByName.get(norm(str(r.subject)));
      const topic = subj?.topics.find((t) => norm(t.name) === norm(str(r.topic)));
      const d = str(r.difficulty).toUpperCase();
      const year = typeof r.year === 'number' && r.year >= 1900 && r.year <= 2200 ? r.year : null;
      questions.push({
        title: str(r.title).slice(0, 200) || 'Questão importada',
        subjectId: subj?.id ?? null, subjectName: subj?.name ?? str(r.subject), topicId: topic?.id ?? null, topicName: topic?.name ?? '',
        source: str(r.source), institution: str(r.institution), year,
        difficulty: d === 'EASY' || d === 'HARD' ? d : 'MEDIUM', kind,
        context: str(r.context), statement, options, correct: kind === 'OBJECTIVE' && LETTERS.slice(0, options.length).includes(correct) ? correct : '',
        gabarito: str(r.gabarito).toLowerCase().startsWith('forn') ? 'fornecido' : 'resolvido',
        justification: str(r.justification), avisos: Array.isArray(r.avisos) ? (r.avisos as unknown[]).map(str).filter(Boolean).slice(0, 4) : [],
      });
    }
    const avisos = Array.isArray(out.avisos) ? (out.avisos as unknown[]).map(str).filter(Boolean).slice(0, 6) : [];
    if (!questions.length) throw new ApiError(422, `O Claude não encontrou questões completas no material.${avisos.length ? ' ' + avisos.join(' ') : ''}`);
    return { questions, avisos, model: o.model ?? 'sonnet', costUsd: res.costUsd };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Grava no banco as questões aprovadas pelo aluno (já com eventuais edições). */
export async function saveImported(list: ImportedQuestion[]) {
  const ids: string[] = [];
  for (const q of list) {
    const input = questionSchema.parse({
      title: q.title, subjectId: q.subjectId, topicId: q.topicId, source: q.source, institution: q.institution, year: q.year,
      difficulty: q.difficulty, kind: q.kind,
      statementHtml: richTextToHtml(q.context ? `${q.context}\n\n${q.statement}` : q.statement),
      options: q.kind === 'OBJECTIVE' ? q.options.map((text, i) => ({ label: LETTERS[i], text })) : [],
      correctOption: q.kind === 'OBJECTIVE' ? q.correct || null : null,
      justification: q.justification ? richTextToHtml(q.justification) : '',
      tags: ['importada'],
    });
    ids.push((await createQuestion(input)).id);
  }
  return { saved: ids.length, ids };
}
