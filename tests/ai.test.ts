import { spawn } from 'node:child_process';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/server/db';
import { lessonSchema } from '@/server/schemas';
import { createLesson } from '@/server/services/lessons';
import { buildArgs, setRunner, type RunOpts, type Runner } from '@/server/ai/claude';
import { buildChatPrompt, chatSchema } from '@/server/ai/chat';
import { answerPlan, deleteSimulado, ensureWeeklySimulado, getSimulado, lastCompletedWeek, listSimulados, startSimulado, weekBounds } from '@/server/services/simulados';
import { htmlToMarkdown } from '@/lib/html-to-md';
import { richTextToHtml } from '@/lib/rich-text';
import { improveLessonField, improveReviewText, updateLessonField, updateReviewNotes } from '@/server/services/ai-improve';
import { exportBackup, restoreBackup } from '@/server/services/backup';

let subjectId: string;
const calls: RunOpts[] = [];

const answers = new Map<string, string>(); // texto-base -> gabarito
let auditHook: (n: number, correct: string) => { solved?: string; leak?: number; ambiguous?: boolean } = () => ({});
let genCount = 0;

/** Runner falso: devolve as questões pedidas, na ordem e com o gabarito indicado no prompt. Também faz o papel do revisor e do reescritor. */
const fake: Runner = {
  async run(o) {
    calls.push(o);
    const props = (o.schema as { properties?: Record<string, unknown> } | undefined)?.properties ?? {};
    if ('audits' in props) {
      const blocks = [...o.prompt.matchAll(/### Questão (\d+)\nTexto-base: (.*)\n/g)];
      const audits = blocks.map((m) => { const n = Number(m[1]); const correct = answers.get(m[2]) ?? 'A'; const h = auditHook(n, correct); return { n, solved: h.solved ?? correct, ambiguous: h.ambiguous ?? false, hints: h.leak && h.leak >= 2 ? ['o texto-base entrega a conclusão'] : [], leak: h.leak ?? 0 }; });
      return { text: '', structured: { audits }, sessionId: 's3', costUsd: 0.001 };
    }
    if (o.system?.includes('REMOVER dicas')) {
      const blocks = [...o.prompt.matchAll(/### Questão \d+ \(aula (\d+), gabarito ([A-E]), nível (\w+)\)/g)];
      const questions = blocks.map((m, i) => { const context = `Texto reescrito sem dicas número ${i} com dados novos.`; answers.set(context, m[2]); return { lesson: Number(m[1]), context, statement: 'Qual afirmação está correta?', options: ['um', 'dois', 'três', 'quatro', 'cinco'], correct: m[2], difficulty: m[3], justification: 'Reescrita.' }; });
      return { text: '', structured: { questions }, sessionId: 's4', costUsd: 0.01 };
    }
    if (o.schema && 'properties' in o.schema && (o.schema as { properties: object }).properties && 'questions' in (o.schema as { properties: object }).properties) {
      const asked = [...o.prompt.matchAll(/^\d+\. aula (\d+) — alternativa correta: ([A-E]) — nível: \w+$/gm)];
      const questions = asked.map((m, i) => ({
        lesson: Number(m[1]),
        context: (() => { const c = `Texto-base número ${i} de ${++genCount} sobre o tema estudado, com dados e contexto.`; answers.set(c, m[2]); return c; })(),
        statement: `Qual afirmação está correta? ($x^2$)`,
        options: ['um', 'dois', 'três', 'quatro', 'cinco'],
        correct: m[2],
        difficulty: i % 3 === 0 ? 'HARD' : 'MEDIUM',
        justification: 'Porque sim.',
      }));
      return { text: '', structured: { questions }, sessionId: 's1', costUsd: 0.01 };
    }
    return { text: '', structured: { improved: '- ponto um\n- ponto dois', warnings: ['faltou X'] }, sessionId: 's2', costUsd: 0.002 };
  },
  async *stream() { /* não usado aqui */ },
};

const mkLesson = (title: string, studiedOn: string) => createLesson(lessonSchema.parse({ title, subjectId, studiedOn, summaryHtml: `<p>Resumo de ${title}</p>` }));
async function waitDone(id: string) {
  for (let i = 0; i < 100; i++) {
    const s = await prisma.simulado.findUnique({ where: { id } });
    if (s && s.status !== 'GENERATING') return s;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timeout aguardando geração');
}

beforeAll(async () => {
  subjectId = (await prisma.subject.create({ data: { name: 'Física IA', color: '#0ea5e9', icon: 'atom' } })).id;
});
beforeEach(async () => {
  calls.length = 0;
  auditHook = () => ({});
  setRunner(fake);
  await prisma.simuladoQuestion.deleteMany();
  await prisma.simulado.deleteMany();
  await prisma.preference.deleteMany({ where: { key: 'aiAutoSimulado' } });
});
afterEach(() => setRunner(null));

describe('semanas (domingo a sábado)', () => {
  it('calcula o intervalo dom–sáb', () => {
    expect(weekBounds('2026-12-10')).toEqual({ start: '2026-12-06', end: '2026-12-12' }); // quinta
    expect(weekBounds('2026-12-06')).toEqual({ start: '2026-12-06', end: '2026-12-12' }); // domingo
    expect(weekBounds('2026-12-12')).toEqual({ start: '2026-12-06', end: '2026-12-12' }); // sábado
    expect(weekBounds('2026-01-01')).toEqual({ start: '2025-12-28', end: '2026-01-03' }); // virada de ano
  });
  it('última semana concluída', () => {
    expect(lastCompletedWeek('2026-12-10')).toEqual({ start: '2026-11-29', end: '2026-12-05' });
    expect(lastCompletedWeek('2026-12-06')).toEqual({ start: '2026-11-29', end: '2026-12-05' }); // domingo já vale a anterior
  });
  it('gabaritos equilibrados', () => {
    const p = answerPlan(10, 3);
    for (const l of 'ABCDE') expect(p.filter((x) => x === l)).toHaveLength(2);
  });
});

describe('Claude CLI: argumentos', () => {
  const files = { empty: 'e.json', central: 'c.json' };
  it('isola a chamada (sem skills, settings, ferramentas nem MCPs do usuário)', () => {
    const a = buildArgs({ prompt: 'x', system: 'sys' }, false, files);
    expect(a).toContain('--tools');
    expect(a[a.indexOf('--tools') + 1]).toBe('');
    expect(a).toContain('--disable-slash-commands');
    expect(a).toContain('--strict-mcp-config');
    expect(a[a.indexOf('--mcp-config') + 1]).toBe('e.json');
    expect(a[a.indexOf('--setting-sources') + 1]).toBe('');
    expect(a).toContain('--no-session-persistence');
    expect(a).not.toContain('--allowedTools');
    expect(a[a.indexOf('--output-format') + 1]).toBe('json');
  });
  it('chat: stream, MCP de leitura e sessão persistida', () => {
    const a = buildArgs({ prompt: 'x', system: 's', model: 'opus', effort: 'max', data: true, persist: true, resume: 'abc' }, true, files);
    expect(a[a.indexOf('--model') + 1]).toBe('opus');
    expect(a[a.indexOf('--effort') + 1]).toBe('max');
    expect(a[a.indexOf('--mcp-config') + 1]).toBe('c.json');
    expect(a[a.indexOf('--allowedTools') + 1]).toBe('mcp__central');
    expect(a[a.indexOf('--resume') + 1]).toBe('abc');
    expect(a).not.toContain('--no-session-persistence');
    expect(a).toContain('--include-partial-messages');
  });
  it('contexto da tela entra no prompt do chat', () => {
    const none = chatSchema.parse({ message: 'oi' });
    expect(buildChatPrompt(none)).toBe('oi');
    const withScreen = chatSchema.parse({ message: 'explique', screen: { path: '/revisoes/1', title: 'Rev', text: 'conteúdo da tela', selection: 'trecho' } });
    const p = buildChatPrompt(withScreen);
    expect(p).toContain('/revisoes/1');
    expect(p).toContain('conteúdo da tela');
    expect(p).toContain('trecho');
    expect(p).toContain('Pergunta do aluno: explique');
    expect(() => chatSchema.parse({ message: '  ' })).toThrow();
  });
});

describe('simulado semanal', () => {
  it('recusa gerar sem aulas na semana', async () => {
    await expect(startSimulado('2026-12-10', { weekStart: '2026-06-07' })).rejects.toMatchObject({ status: 422 });
  });

  it('gera questões estilo ENEM a partir das aulas da semana e salva como questões normais', async () => {
    await mkLesson('Cinemática', '2026-12-07');
    await mkLesson('Dinâmica', '2026-12-09');
    await mkLesson('Fora da semana', '2026-11-01');
    const sim = await startSimulado('2026-12-10', { model: 'haiku', effort: 'low', count: 8 });
    expect(sim.status).toBe('GENERATING');
    expect(sim.weekStart).toBe('2026-12-06');
    expect(sim.lessonCount).toBe(2);
    const fin = await waitDone(sim.id);
    expect(fin.status).toBe('READY');
    expect(fin.done).toBe(8);
    const gen = calls.filter((c) => c.system?.includes('DIFÍCEIS DE VERDADE'));
    expect(gen).toHaveLength(2); // lotes de 6 + 2
    expect(calls.filter((c) => c.system?.includes('revisor de provas'))).toHaveLength(2); // cada lote passa pelo revisor cego
    expect(calls[0].prompt).toContain('Cinemática');
    expect(calls[0].prompt).toMatch(/nível: (EASY|MEDIUM|HARD)/);
    expect(calls[0].prompt).not.toContain('Fora da semana');
    expect(calls[0].model).toBe('haiku');

    const full = await getSimulado(sim.id);
    expect(full.items).toHaveLength(8);
    const q = await prisma.question.findUniqueOrThrow({ where: { id: full.items[0].id }, include: { options: true, tags: { include: { tag: true } } } });
    expect(q.options.map((o) => o.label).sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(q.correctOption).toMatch(/^[A-E]$/);
    expect(q.subjectId).toBe(subjectId);
    expect(q.kind).toBe('OBJECTIVE');
    expect(q.statementHtml).toContain('Texto-base');
    expect(q.tags.map((t) => t.tag.name)).toContain('simulado-2026-12-06');
    // gabarito equilibrado entre as 8 questões
    const letters = new Set((await prisma.question.findMany({ where: { id: { in: full.items.map((i) => i.id) } } })).map((x) => x.correctOption));
    expect(letters.size).toBeGreaterThanOrEqual(4);
    expect((await listSimulados())[0]).toMatchObject({ questionCount: 8, answered: 0 });
  });

  it('descarta questão cujo gabarito o revisor não confirma e gera outra no lugar', async () => {
    await mkLesson('Cinemática', '2026-12-07');
    let first = true;
    auditHook = (n, correct) => { if (first && n === 2) { first = false; return { solved: correct === 'A' ? 'B' : 'A' }; } return {}; };
    const fin = await waitDone((await startSimulado('2026-12-10', { count: 3 })).id);
    expect(fin.status).toBe('READY');
    expect(fin.done).toBe(3);
    expect(calls.filter((c) => c.system?.includes('DIFÍCEIS DE VERDADE'))).toHaveLength(2); // lote + reposição da questão descartada
  });

  it('reescreve questões com dicas relevantes e mantém o gabarito', async () => {
    await mkLesson('Cinemática', '2026-12-07');
    auditHook = (n) => (n === 1 ? { leak: 3 } : {});
    const sim = await startSimulado('2026-12-10', { count: 3 });
    const fin = await waitDone(sim.id);
    expect(fin.done).toBe(3);
    expect(calls.some((c) => c.system?.includes('REMOVER dicas'))).toBe(true);
    const items = (await getSimulado(sim.id)).items;
    const q1 = await prisma.question.findUniqueOrThrow({ where: { id: items[0].id } });
    expect(q1.statementHtml).toContain('reescrito');
    expect(q1.correctOption).toMatch(/^[A-E]$/);
  });

  it('marca como falha quando o Claude não devolve questões válidas', async () => {
    await mkLesson('Ondas', '2026-12-08');
    setRunner({ ...fake, async run() { return { text: 'lixo', structured: { questions: [{ lesson: 1 }] }, sessionId: '', costUsd: 0 }; } });
    const sim = await startSimulado('2026-12-10', { count: 3 });
    const fin = await waitDone(sim.id);
    expect(fin.status).toBe('FAILED');
    expect(fin.error).toMatch(/válidas/);
  });

  it('erro do CLI (ex.: sem login) vira falha explicada', async () => {
    await mkLesson('Ondas', '2026-12-08');
    const { ApiError } = await import('@/server/http');
    setRunner({ ...fake, async run() { throw new ApiError(401, 'O Claude CLI não está logado.'); } });
    const fin = await waitDone((await startSimulado('2026-12-10', { count: 3 })).id);
    expect(fin.status).toBe('FAILED');
    expect(fin.error).toMatch(/logado/);
  });

  it('simulado órfão (servidor reiniciado) não fica preso em "gerando"', async () => {
    const s = await prisma.simulado.create({ data: { weekStart: '2026-12-06', weekEnd: '2026-12-12', title: 'x', status: 'GENERATING' } });
    const list = await listSimulados();
    expect(list.find((x) => x.id === s.id)?.status).toBe('FAILED');
  });

  it('exclui o simulado, opcionalmente com as questões', async () => {
    await mkLesson('Termologia', '2026-12-08');
    const sim = await startSimulado('2026-12-10', { count: 3 });
    await waitDone(sim.id);
    const ids = (await getSimulado(sim.id)).items.map((i) => i.id);
    await deleteSimulado(sim.id, true);
    expect(await prisma.simulado.count({ where: { id: sim.id } })).toBe(0);
    expect(await prisma.question.count({ where: { id: { in: ids }, deletedAt: null } })).toBe(0);
  });

  it('geração automática: só da semana concluída, uma vez, respeitando a configuração', async () => {
    await mkLesson('Eletricidade', '2026-12-02'); // semana 29/11–05/12
    await prisma.preference.create({ data: { key: 'aiAutoSimulado', value: '0' } });
    expect(await ensureWeeklySimulado('2026-12-10')).toMatchObject({ started: false, reason: 'desativado' });
    await prisma.preference.deleteMany({ where: { key: 'aiAutoSimulado' } });
    const a = await ensureWeeklySimulado('2026-12-10');
    expect(a).toMatchObject({ started: true });
    await waitDone((a as { id: string }).id);
    expect(await ensureWeeklySimulado('2026-12-10')).toMatchObject({ started: false, reason: 'ja-existe' });
    expect((await prisma.simulado.findFirstOrThrow()).weekStart).toBe('2026-11-29');
  });

  it('automático sem aulas na semana não gera nada', async () => {
    expect(await ensureWeeklySimulado('2031-03-12')).toMatchObject({ started: false, reason: 'sem-aulas' });
  });

  it('simulados entram no backup e voltam na restauração', async () => {
    await mkLesson('Óptica', '2026-12-08');
    const sim = await startSimulado('2026-12-10', { count: 3 });
    await waitDone(sim.id);
    const b = await exportBackup(false);
    expect((b.data.simulados as unknown[]).length).toBe(1);
    expect((b.data.simuladoQuestions as unknown[]).length).toBe(3);
    await restoreBackup(JSON.parse(JSON.stringify(b)));
    expect((await getSimulado(sim.id)).items).toHaveLength(3);
  });
});

describe('melhorar revisão', () => {
  it('devolve proposta sem gravar, e exige texto', async () => {
    const l = await mkLesson('Gravitação', '2026-12-01');
    const r = await prisma.review.findFirstOrThrow({ where: { lessonId: l.id } });
    await expect(improveReviewText(r.id, 'recalledNotes', ' ')).rejects.toMatchObject({ status: 400 });
    const out = await improveReviewText(r.id, 'recalledNotes', 'lembrei que a força depende da massa e distancia', 'haiku', 'low');
    expect(out.improved).toContain('ponto um');
    expect(out.warnings).toEqual(['faltou X']);
    expect(calls.at(-1)?.prompt).toContain('lembrei que a força');
    expect(calls.at(-1)?.prompt).toContain('Resumo de Gravitação');
    expect((await prisma.review.findUniqueOrThrow({ where: { id: r.id } })).recalledNotes).toBe('');
    await expect(improveReviewText('inexistente', 'recalledNotes', 'abc def')).rejects.toMatchObject({ status: 404 });
  });
  it('salva anotações mesmo com a revisão concluída', async () => {
    const l = await mkLesson('Campo elétrico', '2026-12-01');
    const r = await prisma.review.findFirstOrThrow({ where: { lessonId: l.id } });
    await prisma.review.update({ where: { id: r.id }, data: { status: 'DONE' } });
    await updateReviewNotes(r.id, { recalledNotes: 'novo texto' });
    expect((await prisma.review.findUniqueOrThrow({ where: { id: r.id } })).recalledNotes).toBe('novo texto');
  });
});

describe('melhorar o texto da aula', () => {
  it('converte HTML do editor em Markdown e volta sem perder fórmulas, listas e tabelas', () => {
    const md = '## Título\n\nTexto com **negrito** e $x^2$.\n\n- um\n- dois\n\n$a = b < c$\n\n| A | B |\n| --- | --- |\n| 1 | 2 |';
    const back = htmlToMarkdown(richTextToHtml(md));
    expect(back).toBe(md);
  });
  it('propõe nova versão sem gravar e depois grava só o campo pedido', async () => {
    const l = await mkLesson('Termologia', '2026-12-01');
    await prisma.lesson.update({ where: { id: l.id }, data: { summaryHtml: '<p>calor passa do <strong>quente</strong> pro frio, $Q = mc\Delta T$ eh a formula</p>' } });
    const out = await improveLessonField(l.id, 'summaryHtml', 'haiku', 'low');
    expect(out.html).toContain('<ul>');
    expect(calls.at(-1)?.prompt).toContain('**quente**');
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: l.id } })).summaryHtml).toContain('eh a formula');
    await expect(improveLessonField(l.id, 'notesHtml')).rejects.toMatchObject({ status: 400 });
    await expect(improveLessonField('nada', 'summaryHtml')).rejects.toMatchObject({ status: 404 });
    await updateLessonField(l.id, 'summaryHtml', out.html);
    const after = await prisma.lesson.findUniqueOrThrow({ where: { id: l.id } });
    expect(after.summaryHtml).toBe(out.html);
    expect(after.title).toBe('Termologia');
  });
});

describe('servidor MCP (somente leitura)', () => {
  it('responde initialize, lista ferramentas e executa uma consulta', async () => {
    const l = await mkLesson('Aula MCP visível', '2026-12-03');
    const dbUrl = `file:${path.resolve(__dirname, '../prisma/test.db')}`;
    const child = spawn(process.execPath, [path.resolve(__dirname, '../scripts/mcp-central.mjs')], { env: { ...process.env, DATABASE_URL: dbUrl }, stdio: ['pipe', 'pipe', 'inherit'] });
    const replies = new Map<number, { result?: { tools?: { name: string }[]; content?: { text: string }[] }; error?: unknown }>();
    let buf = '';
    child.stdout.on('data', (d) => { buf += String(d); let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); replies.set(m.id, m); } });
    const send = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    send({ method: 'notifications/initialized' });
    send({ id: 2, method: 'tools/list' });
    send({ id: 3, method: 'tools/call', params: { name: 'ler_aula', arguments: { id: l.id } } });
    send({ id: 4, method: 'tools/call', params: { name: 'nao_existe', arguments: {} } });
    for (let i = 0; i < 100 && replies.size < 4; i++) await new Promise((r) => setTimeout(r, 100));
    child.stdin.end();
    expect(replies.get(1)?.result).toBeTruthy();
    const names = replies.get(2)!.result!.tools!.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['listar_aulas', 'ler_aula', 'listar_revisoes', 'buscar_questoes', 'resumo_estudos']));
    expect(replies.get(3)!.result!.content![0].text).toContain('Resumo de Aula MCP visível');
    expect(replies.get(4)?.error).toBeTruthy();
  });
});
