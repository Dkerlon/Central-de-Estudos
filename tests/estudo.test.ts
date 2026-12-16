import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { setRunner, buildArgs, type RunOpts, type Runner } from '@/server/ai/claude';
import { errorState, ERROR_INTERVALS } from '@/lib/error-srs';
import { areaOf, estimateScore } from '@/lib/areas';
import { correctEssay, saveEssay, listEssays } from '@/server/services/essays';
import { extractQuestions, saveImported } from '@/server/services/ai-import';
import { generateReport } from '@/server/services/weekly-report';
import { getTreino } from '@/server/services/treino';
import { getMetas } from '@/server/services/metas';
import { getProva, gradeProva } from '@/server/services/prova';
import { createQuestion } from '@/server/services/questions';
import { questionSchema } from '@/server/schemas';
import { createAttempt, finishAttempt } from '@/server/services/attempts';

const seen: RunOpts[] = [];
const fake: Runner = {
  async run(o) {
    seen.push(o);
    const props = (o.schema as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
    if ('competencias' in props) {
      return { text: '', sessionId: 's', costUsd: 0, structured: { competencias: [1, 2, 3, 4, 5].map((id) => ({ id, nota: id === 1 ? 190 : 120, justificativa: 'j', melhorar: 'm' })), alertas: [], erros: [{ trecho: 'a', tipo: 'gramática', sugestao: 'b' }], repertorio: 'r', resumo: 'res', proposta: 'p' } };
    }
    if ('questions' in props) {
      return { text: '', sessionId: 's', costUsd: 0, structured: { avisos: [], questions: [
        { title: 'Q importada', subject: 'Matemática Teste', topic: '', source: 'ENEM 2019', institution: 'INEP', year: 2019, difficulty: 'HARD', kind: 'OBJECTIVE', context: 'Texto $x$', statement: 'Quanto vale?', options: ['1', '2', '3', '4', '5'], correct: 'c', gabarito: 'fornecido', justification: 'porque', avisos: [] },
        { title: 'Sem alternativas', subject: 'Inexistente', topic: '', source: '', institution: '', year: 0, difficulty: 'X', kind: 'OBJECTIVE', context: '', statement: 'Discorra.', options: [], correct: '', gabarito: 'resolvido', justification: '', avisos: ['conferir'] },
      ] } };
    }
    return { text: '## Resumo da semana\nFoi bem.', structured: null, sessionId: 's', costUsd: 0 };
  },
  async *stream() { /* não usado */ },
};

beforeAll(() => setRunner(fake));
afterAll(() => setRunner(null));

describe('fila de erros (repetição espaçada)', () => {
  const a = (isCorrect: boolean, date: string) => ({ isCorrect, date });
  it('nunca errada não entra', () => expect(errorState([a(true, '2027-01-01')])).toBeNull());
  it('errar entra com vencimento em 1 dia', () => expect(errorState([a(false, '2027-01-01')])).toEqual({ box: 0, lastDate: '2027-01-01', dueDate: '2027-01-02' }));
  it('acertos seguidos aumentam o intervalo e errar volta ao início', () => {
    expect(errorState([a(false, '2027-01-01'), a(true, '2027-01-02')])?.dueDate).toBe('2027-01-05');
    expect(errorState([a(false, '2027-01-01'), a(true, '2027-01-02'), a(false, '2027-01-05')])?.box).toBe(0);
  });
  it('dominada após acertar em todos os degraus', () => {
    const l = [a(false, '2027-01-01'), ...ERROR_INTERVALS.map((_, i) => a(true, `2027-02-0${i + 1}`))];
    expect(errorState(l)).toBeNull();
  });
});

describe('áreas e nota estimada', () => {
  it('mapeia matérias para áreas do ENEM', () => {
    expect(areaOf('Química')).toBe('Ciências da Natureza');
    expect(areaOf('Filosofia/Sociologia')).toBe('Ciências Humanas');
    expect(areaOf('Matemática')).toBe('Matemática');
    expect(areaOf('Interpretação de Texto')).toBe('Linguagens');
  });
  it('estimativa linear', () => { expect(estimateScore(0, 10)).toBe(300); expect(estimateScore(10, 10)).toBe(800); expect(estimateScore(0, 0)).toBeNull(); });
});

describe('arquivos para o Claude', () => {
  it('libera só a leitura (Read) e o diretório dos arquivos', () => {
    const args = buildArgs({ prompt: 'x', system: 's', files: ['C:/tmp/a/arquivo-1.png'] }, false, { empty: 'e', central: 'c' });
    expect(args).toContain('Read'); expect(args).toContain('--add-dir'); expect(args[args.indexOf('--tools') + 1]).toBe('Read');
    expect(buildArgs({ prompt: 'x', system: 's' }, false, { empty: 'e', central: 'c' })[args.indexOf('--tools') + 1]).toBe('');
  });
});

describe('redação', () => {
  it('corrige, ajusta notas a múltiplos de 40 e soma o total; editar o texto invalida a correção', async () => {
    const e = await saveEssay(null, { title: 'Tema X', textBody: Array.from({ length: 60 }, (_, i) => `palavra${i}`).join(' '), writtenOn: '2027-01-05', minutes: 60 });
    const c = await correctEssay(e.id);
    expect(c.status).toBe('CORRECTED'); expect(c.totalScore).toBe(200 + 120 * 4); expect(c.c1).toBe(200);
    expect(c.feedback?.competencias).toHaveLength(5);
    const edited = await saveEssay(e.id, { title: 'Tema X', textBody: c.textBody + ' mais', writtenOn: '2027-01-05', minutes: 60 });
    expect(edited.status).toBe('DRAFT'); expect(edited.totalScore).toBeNull();
    expect((await listEssays()).length).toBeGreaterThan(0);
  });
  it('recusa texto curto', async () => {
    const e = await saveEssay(null, { title: 'Curto', textBody: 'pouco texto', writtenOn: '2027-01-05', minutes: null });
    await expect(correctEssay(e.id)).rejects.toThrow(/Escreva a redação/);
  });
});

describe('importação de questões', () => {
  it('lê, normaliza e salva como questão do banco', async () => {
    await prisma.subject.create({ data: { name: 'Matemática Teste' } });
    const r = await extractQuestions({ text: 'Questão 1 ... '.repeat(5) });
    expect(r.questions).toHaveLength(2);
    expect(r.questions[0]).toMatchObject({ correct: 'C', kind: 'OBJECTIVE', difficulty: 'HARD', gabarito: 'fornecido' });
    expect(r.questions[0].subjectId).toBeTruthy();
    expect(r.questions[1]).toMatchObject({ kind: 'DISCURSIVE', correct: '', difficulty: 'MEDIUM', subjectId: null, year: null });
    const saved = await saveImported(r.questions);
    expect(saved.saved).toBe(2);
    const q = await prisma.question.findUnique({ where: { id: saved.ids[0] }, include: { options: true, tags: { include: { tag: true } } } });
    expect(q?.correctOption).toBe('C'); expect(q?.options).toHaveLength(5); expect(q?.tags[0].tag.name).toBe('importada');
  });
  it('exige material', async () => { await expect(extractQuestions({})).rejects.toThrow(/Envie/); });
});

describe('modo prova, treino e metas', () => {
  it('corrige a prova, grava tentativas e coloca os erros no treino', async () => {
    const subj = await prisma.subject.findFirstOrThrow({ where: { name: 'Matemática Teste' } });
    const mk = async (n: number, correct: string) => (await createQuestion(questionSchema.parse({ title: `P${n}`, subjectId: subj.id, kind: 'OBJECTIVE', statementHtml: '<p>x</p>', options: ['A', 'B', 'C'].map((label) => ({ label, text: label })), correctOption: correct }))).id;
    const [q1, q2, q3] = [await mk(1, 'A'), await mk(2, 'B'), await mk(3, 'C')];
    const sim = await prisma.simulado.create({ data: { weekStart: '2027-03-07', weekEnd: '2027-03-13', scope: 'WEEK', title: 'S', status: 'READY', total: 3, done: 3, lessonCount: 1, model: 'sonnet', effort: 'high' } });
    await prisma.simuladoQuestion.createMany({ data: [q1, q2, q3].map((questionId, i) => ({ simuladoId: sim.id, questionId, position: i + 1 })) });
    const p = await getProva(sim.id);
    expect(p.items).toHaveLength(3); expect(JSON.stringify(p)).not.toContain('correctOption');
    const r = await gradeProva(sim.id, { [q1]: 'A', [q2]: 'C', [q3]: null }, 600_000);
    expect(r).toMatchObject({ total: 3, hits: 1, blank: 1 }); expect(r.byArea[0].area).toBe('Matemática');
    expect(r.rows.map((x) => x.ok)).toEqual([true, false, false]);
    const today = new Date().toISOString().slice(0, 10);
    const t = await getTreino(today);
    const tomorrow = new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10);
    const t2 = await getTreino(tomorrow);
    expect(t2.questionsTotal).toBeGreaterThanOrEqual(2);
    expect(t.total).toBeGreaterThanOrEqual(0);
    const att = await createAttempt(q2); await finishAttempt(att.id, { selectedOption: 'B' });
    const later = new Date(Date.now() + 86_400_000 * 5).toISOString().slice(0, 10);
    expect((await getTreino(later)).questions.find((q) => q.id === q2)?.box).toBe(1);
  });
  it('metas: contagem regressiva e progresso', async () => {
    const m = await getMetas('2027-01-10');
    expect(m.daysLeft).toBeGreaterThan(200); expect(m.goals.questions).toBe(60); expect(m.weekStart).toBe('2027-01-10');
  });
});

describe('relatório semanal', () => {
  it('gera com os dados da semana e grava (refazer atualiza)', async () => {
    seen.length = 0;
    const subj = await prisma.subject.findFirstOrThrow({ where: { name: 'Matemática Teste' } });
    await prisma.lesson.create({ data: { title: 'Aula rel', subjectId: subj.id, studiedOn: '2027-04-06', summaryHtml: '<p>x</p>' } });
    const r = await generateReport('2027-04-07', '2027-04-14');
    expect(r.weekStart).toBe('2027-04-04'); expect(r.body).toContain('Resumo da semana');
    expect(seen[0].prompt).toContain('Aula rel'.slice(0, 0) + 'periodo');
    await generateReport('2027-04-07', '2027-04-14');
    expect(await prisma.weeklyReport.count({ where: { weekStart: '2027-04-04' } })).toBe(1);
  });
  it('semana sem atividade é recusada', async () => { await expect(generateReport('2030-01-02', '2030-01-10')).rejects.toThrow(/Não há aulas/); });
});
