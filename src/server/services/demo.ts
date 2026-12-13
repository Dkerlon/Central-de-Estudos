import { prisma } from '../db';
import { addDays, computeReviewDates } from '@/lib/dates';
import { REVIEW_STAGES } from '@/lib/dates';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const im = (latex: string) => `<span data-type="inline-math" data-latex="${esc(latex)}"></span>`;
const bm = (latex: string) => `<div data-type="block-math" data-latex="${esc(latex)}"></div>`;

const DEMO_TAGS = ['raízes', 'aproximação', 'demo'];

export async function demoStatus() {
  const [q, f, l] = await Promise.all([prisma.question.count({ where: { isDemo: true } }), prisma.formula.count({ where: { isDemo: true } }), prisma.lesson.count({ where: { isDemo: true } })]);
  return { loaded: q + f + l > 0, questions: q, formulas: f, lessons: l };
}

async function tagIds(names: string[]) {
  const ids: string[] = [];
  for (const name of names) {
    const t = (await prisma.tag.findFirst({ where: { name } })) ?? (await prisma.tag.create({ data: { name } }));
    ids.push(t.id);
  }
  return ids;
}

export async function loadDemo(today: string) {
  if ((await demoStatus()).loaded) return { already: true, ...(await demoStatus()) };

  const subject = (await prisma.subject.findFirst({ where: { name: 'Matemática' } })) ?? (await prisma.subject.create({ data: { name: 'Matemática', color: '#6366f1', icon: 'sigma' } }));
  const topic = (await prisma.topic.findFirst({ where: { subjectId: subject.id, name: 'Conjuntos numéricos', parentId: null } })) ?? (await prisma.topic.create({ data: { subjectId: subject.id, name: 'Conjuntos numéricos' } }));
  const sub = (await prisma.topic.findFirst({ where: { subjectId: subject.id, parentId: topic.id, name: 'Números irracionais' } })) ?? (await prisma.topic.create({ data: { subjectId: subject.id, parentId: topic.id, name: 'Números irracionais' } }));
  const tIds = await tagIds(DEMO_TAGS);

  const formula = await prisma.formula.create({
    data: {
      name: 'Aproximação de raízes quadradas',
      kind: 'MACETE',
      latex: '\\sqrt{x} \\approx \\dfrac{x + Q}{2\\sqrt{Q}}',
      description: 'Técnica para estimar o valor de uma raiz quadrada utilizando um quadrado perfeito $Q$ próximo do número desejado. Serve para estabelecer limites e comparar valores sem calculadora.',
      whenToUse: 'Quando for preciso estimar ou limitar uma raiz não exata (por exemplo, para comparar $\\sqrt{8}+\\sqrt{11}$ com um inteiro).',
      howToIdentify: 'A questão pede comparação, intervalo ou estimativa envolvendo raízes não exatas e não há calculadora.',
      example: '$\\sqrt{23} \\approx \\dfrac{23+25}{2 \\times 5} = \\dfrac{48}{10} = 4{,}8$',
      notes: 'É uma aproximação, não uma igualdade exata. O erro diminui quanto mais próximo $Q$ estiver de $x$. A estimativa é sempre ligeiramente maior que o valor real.',
      isApproximation: true,
      subjectId: subject.id,
      topicId: topic.id,
      isDemo: true,
      tags: { create: tIds.slice(0, 2).map((tagId) => ({ tagId })) },
    },
  });

  const question = await prisma.question.create({
    data: {
      title: 'Conjuntos numéricos — soma de raízes (demonstração)',
      subjectId: subject.id,
      topicId: topic.id,
      subtopicId: sub.id,
      source: 'Exemplo do aplicativo',
      institution: 'Demonstração',
      year: 2024,
      difficulty: 'MEDIUM',
      kind: 'OBJECTIVE',
      statementHtml: `<p>Considere o número irracional ${im('x = \\sqrt{8} + \\sqrt{11}')}. Assinale a alternativa correta:</p>`,
      correctOption: 'C',
      justification: 'Aproximando cada raiz por quadrados perfeitos próximos, x ≈ 37/6 ≈ 6,17, portanto 6 < x < 7.',
      isDemo: true,
      options: {
        create: [
          { label: 'A', text: '$x < 5$', position: 0 },
          { label: 'B', text: '$5 < x < 6$', position: 1 },
          { label: 'C', text: '$6 < x < 7$', position: 2 },
          { label: 'D', text: '$7 < x$', position: 3 },
        ],
      },
      tags: { create: tIds.map((tagId) => ({ tagId })) },
      formulas: { create: [{ formulaId: formula.id }] },
    },
  });

  const solution = (extra: string) =>
    `<h2>Ideia</h2><p>Usar quadrados perfeitos próximos para estimar cada raiz.</p><ol><li><p>${im('\\sqrt{8} \\approx \\dfrac{8+9}{2\\cdot 3} = \\dfrac{17}{6}')}</p></li><li><p>${im('\\sqrt{11} \\approx \\dfrac{11+9}{2\\cdot 3} = \\dfrac{20}{6}')}</p></li></ol>${bm('\\sqrt{8}+\\sqrt{11} \\approx \\dfrac{37}{6} \\approx 6{,}17')}<p>${extra}</p>`;

  const now = Date.now();
  const mkAttempt = async (number: number, data: { elapsedMs: number; selectedOption: string; outcome: string; isCorrect: boolean; errorReason?: string; errorNote?: string; difficultyNotes?: string; html: string; daysAgo: number }) => {
    const start = new Date(now - data.daysAgo * 86400000 - data.elapsedMs - 60000);
    const end = new Date(now - data.daysAgo * 86400000);
    const a = await prisma.attempt.create({
      data: {
        questionId: question.id, number, status: 'FINISHED', startedAt: start, finishedAt: end, elapsedMs: data.elapsedMs,
        selectedOption: data.selectedOption, outcome: data.outcome, isCorrect: data.isCorrect, errorReason: data.errorReason ?? null,
        errorNote: data.errorNote ?? '', difficultyNotes: data.difficultyNotes ?? '', solutionHtml: data.html,
      },
    });
    await prisma.timerSegment.create({ data: { attemptId: a.id, startedAt: new Date(start.getTime() + 60000), endedAt: end } });
  };
  await mkAttempt(1, { elapsedMs: 5 * 60000 + 12000, selectedOption: 'B', outcome: 'WRONG', isCorrect: false, errorReason: 'FORGOT_FORMULA', errorNote: 'Tentei estimar de cabeça e arredondei as duas raízes para baixo.', difficultyNotes: 'Não lembrei da técnica de aproximação.', html: `<p>Tentei ${im('\\sqrt{8}\\approx 2{,}8')} e ${im('\\sqrt{11}\\approx 3{,}3')}, somando 6,1 — mas errei o arredondamento.</p>`, daysAgo: 3 });
  await mkAttempt(2, { elapsedMs: 2 * 60000 + 8000, selectedOption: 'C', outcome: 'CORRECT', isCorrect: true, html: solution('Resposta: alternativa <strong>C</strong>.'), daysAgo: 1 });

  const lessonA = await createDemoLesson('Números racionais e irracionais', addDays(today, -1), subject.id, topic.id, sub.id, formula.id, tIds[0]);
  await createDemoLesson('Aproximação de raízes e comparação de números reais', addDays(today, -8), subject.id, topic.id, sub.id, formula.id, tIds[1], true);
  void lessonA;
  void computeReviewDates;
  return { already: false, ...(await demoStatus()) };
}

async function createDemoLesson(title: string, studiedOn: string, subjectId: string, topicId: string, subtopicId: string, formulaId: string, tagId: string, markD1Done = false) {
  const dates = computeReviewDates(studiedOn);
  const lesson = await prisma.lesson.create({
    data: {
      title, subjectId, topicId, subtopicId, studiedOn, isDemo: true, studyMinutes: 50,
      summaryHtml: `<h2>Resumo</h2><p>Todo número racional pode ser escrito como fração ${im('\\dfrac{a}{b}')} com ${im('b \\neq 0')}. Os irracionais têm representação decimal infinita e não periódica, como ${im('\\sqrt{2}')} e ${im('\\pi')}.</p><ul><li><p>${im('\\mathbb{Q} \\cup \\mathbb{I} = \\mathbb{R}')}</p></li><li><p>${im('\\mathbb{Q} \\cap \\mathbb{I} = \\varnothing')}</p></li></ul>`,
      notesHtml: '<p>Cair em prova: classificar números e estimar raízes sem calculadora.</p>',
      keyConceptsHtml: `<p>Fórmula-chave: ${im('\\sqrt{x} \\approx \\dfrac{x+Q}{2\\sqrt{Q}}')}</p>`,
      tags: { create: [{ tagId }] },
      formulas: { create: [{ formulaId }] },
      reviews: { create: REVIEW_STAGES.map(({ stage }) => ({ stage, originalDate: dates[stage], scheduledDate: dates[stage] })) },
    },
  });
  if (markD1Done) {
    await prisma.review.update({ where: { lessonId_stage: { lessonId: lesson.id, stage: 'D1' } }, data: { status: 'DONE', completedAt: new Date(), completedOn: dates.D1, rating: 'OK', recalledNotes: 'Lembrei a definição, mas confundi um exemplo.' } });
  }
  return lesson;
}

export async function removeDemo() {
  const res = await prisma.$transaction([
    prisma.question.deleteMany({ where: { isDemo: true } }),
    prisma.formula.deleteMany({ where: { isDemo: true } }),
    prisma.lesson.deleteMany({ where: { isDemo: true } }),
  ]);
  // etiquetas criadas pela demonstração que ficaram sem uso
  for (const name of DEMO_TAGS) {
    const t = await prisma.tag.findFirst({ where: { name }, include: { _count: { select: { questions: true, formulas: true, lessons: true } } } });
    if (t && t._count.questions + t._count.formulas + t._count.lessons === 0) await prisma.tag.delete({ where: { id: t.id } });
  }
  return { removed: { questions: res[0].count, formulas: res[1].count, lessons: res[2].count } };
}
