#!/usr/bin/env node
/**
 * Servidor MCP (stdio) SOMENTE LEITURA da Central de Estudos.
 * O Claude CLI o inicia sozinho quando o chat pede "acesso aos meus dados".
 * Também pode ser registrado manualmente:
 *   claude mcp add central -- node D:/Desenvolvimento/WQ/scripts/mcp-central.mjs
 * Protocolo: JSON-RPC 2.0, uma mensagem por linha (transporte stdio do MCP). Sem dependências além do Prisma.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import readline from 'node:readline';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = `file:${path.join(ROOT, 'prisma', 'dev.db')}`;
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const stripHtml = (html) =>
  !html ? '' : String(html)
    .replace(/<(span|div)[^>]*data-latex="([^"]*)"[^>]*>[^<]*<\/\1>/g, ' $$$2$$ ')
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/div|\/tr)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const lim = (v, d = 15) => Math.min(Math.max(Number(v) || d, 1), 40);
const contains = (q) => ({ contains: String(q) });

const TOOLS = [
  {
    name: 'listar_aulas',
    description: 'Lista aulas/resumos registrados (mais recentes primeiro). Filtros opcionais: período (AAAA-MM-DD), matéria, texto.',
    inputSchema: { type: 'object', properties: { de: { type: 'string' }, ate: { type: 'string' }, materia: { type: 'string' }, busca: { type: 'string' }, limite: { type: 'number' } } },
    run: async (a) => {
      const rows = await prisma.lesson.findMany({
        where: {
          deletedAt: null,
          ...(a.de || a.ate ? { studiedOn: { ...(a.de ? { gte: a.de } : {}), ...(a.ate ? { lte: a.ate } : {}) } } : {}),
          ...(a.materia ? { subject: { name: contains(a.materia) } } : {}),
          ...(a.busca ? { OR: [{ title: contains(a.busca) }, { summaryHtml: contains(a.busca) }, { notesHtml: contains(a.busca) }] } : {}),
        },
        include: { subject: true, topic: true },
        orderBy: [{ studiedOn: 'desc' }, { createdAt: 'desc' }],
        take: lim(a.limite),
      });
      return rows.length ? rows.map((l) => `- [${l.id}] ${l.studiedOn} · ${l.subject?.name ?? 'sem matéria'}${l.topic ? ` / ${l.topic.name}` : ''} · ${l.title}`).join('\n') : 'Nenhuma aula encontrada.';
    },
  },
  {
    name: 'ler_aula',
    description: 'Lê uma aula completa (resumo, anotações, conceitos-chave, fórmulas e revisões D1/D7/D30) pelo id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: async (a) => {
      const l = await prisma.lesson.findFirst({ where: { id: String(a.id), deletedAt: null }, include: { subject: true, topic: true, reviews: true, formulas: { include: { formula: true } } } });
      if (!l) return 'Aula não encontrada.';
      return [
        `# ${l.title}`, `Matéria: ${l.subject?.name ?? '-'} · Assunto: ${l.topic?.name ?? '-'} · Estudada em ${l.studiedOn}`,
        `## Resumo\n${cut(stripHtml(l.summaryHtml), 8000) || '(vazio)'}`,
        l.notesHtml ? `## Anotações\n${cut(stripHtml(l.notesHtml), 4000)}` : '',
        l.keyConceptsHtml ? `## Conceitos-chave\n${cut(stripHtml(l.keyConceptsHtml), 3000)}` : '',
        l.formulas.length ? `## Fórmulas\n${l.formulas.map((x) => `- ${x.formula.name}: ${x.formula.latex}`).join('\n')}` : '',
        `## Revisões\n${l.reviews.map((r) => `- ${r.stage} em ${r.scheduledDate}: ${r.status}${r.rating ? ` (${r.rating})` : ''}`).join('\n') || '-'}`,
      ].filter(Boolean).join('\n\n');
    },
  },
  {
    name: 'listar_revisoes',
    description: 'Lista revisões espaçadas. status: pendentes | atrasadas | concluidas | todas.',
    inputSchema: { type: 'object', properties: { status: { type: 'string' }, limite: { type: 'number' } } },
    run: async (a) => {
      const t = today();
      const s = String(a.status || 'pendentes');
      const where = s === 'concluidas' ? { status: 'DONE' } : s === 'atrasadas' ? { status: { not: 'DONE' }, scheduledDate: { lt: t } } : s === 'todas' ? {} : { status: { not: 'DONE' } };
      const rows = await prisma.review.findMany({ where: { ...where, lesson: { deletedAt: null } }, include: { lesson: { include: { subject: true } } }, orderBy: { scheduledDate: 'asc' }, take: lim(a.limite, 20) });
      return rows.length ? rows.map((r) => `- [${r.id}] ${r.stage} em ${r.scheduledDate}${r.status !== 'DONE' && r.scheduledDate < t ? ' (ATRASADA)' : ''} · ${r.status} · ${r.lesson.subject?.name ?? ''} · ${r.lesson.title}`).join('\n') : 'Nenhuma revisão.';
    },
  },
  {
    name: 'ler_revisao',
    description: 'Lê uma revisão (o que o aluno lembrou, dificuldades, avaliação) e o resumo da aula, pelo id da revisão.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: async (a) => {
      const r = await prisma.review.findFirst({ where: { id: String(a.id) }, include: { lesson: true } });
      if (!r) return 'Revisão não encontrada.';
      return [`# Revisão ${r.stage} — ${r.lesson.title}`, `Programada: ${r.scheduledDate} · Status: ${r.status}${r.rating ? ` · Avaliação: ${r.rating}` : ''}`, `## O que o aluno lembrou\n${r.recalledNotes || '(vazio)'}`, `## Dificuldades\n${r.difficultyNote || '(vazio)'}`, `## Resumo da aula\n${cut(stripHtml(r.lesson.summaryHtml), 6000) || '(vazio)'}`].join('\n\n');
    },
  },
  {
    name: 'buscar_questoes',
    description: 'Busca questões do banco por texto ou matéria. Mostra taxa de acerto quando há tentativas.',
    inputSchema: { type: 'object', properties: { busca: { type: 'string' }, materia: { type: 'string' }, limite: { type: 'number' } } },
    run: async (a) => {
      const rows = await prisma.question.findMany({
        where: { deletedAt: null, ...(a.materia ? { subject: { name: contains(a.materia) } } : {}), ...(a.busca ? { OR: [{ title: contains(a.busca) }, { statementHtml: contains(a.busca) }] } : {}) },
        include: { subject: true, attempts: { where: { status: 'FINISHED' }, select: { isCorrect: true } } },
        orderBy: { createdAt: 'desc' },
        take: lim(a.limite),
      });
      return rows.length ? rows.map((q) => { const n = q.attempts.length; const ok = q.attempts.filter((t) => t.isCorrect).length; return `- [${q.id}] ${q.subject?.name ?? ''} · ${q.difficulty} · ${q.title}${n ? ` · acertos ${ok}/${n}` : ''}`; }).join('\n') : 'Nenhuma questão encontrada.';
    },
  },
  {
    name: 'ler_questao',
    description: 'Lê uma questão completa (enunciado, alternativas, gabarito, justificativa e histórico de tentativas).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: async (a) => {
      const q = await prisma.question.findFirst({ where: { id: String(a.id), deletedAt: null }, include: { subject: true, options: { orderBy: { position: 'asc' } }, attempts: { orderBy: { number: 'asc' } } } });
      if (!q) return 'Questão não encontrada.';
      return [`# ${q.title}`, `Matéria: ${q.subject?.name ?? '-'} · Dificuldade: ${q.difficulty}`, stripHtml(q.statementHtml), q.options.map((o) => `${o.label}) ${o.text}`).join('\n'), `Gabarito: ${q.correctOption ?? '-'}`, q.justification ? `Justificativa: ${cut(stripHtml(q.justification), 3000)}` : '', q.attempts.length ? `Tentativas:\n${q.attempts.map((t) => `- #${t.number} ${t.status} · marcou ${t.selectedOption ?? '-'} · ${t.outcome ?? '-'}${t.errorReason ? ` · erro: ${t.errorReason}` : ''}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
    },
  },
  {
    name: 'listar_formulas',
    description: 'Lista fórmulas, macetes e técnicas, com filtro opcional por texto.',
    inputSchema: { type: 'object', properties: { busca: { type: 'string' }, limite: { type: 'number' } } },
    run: async (a) => {
      const rows = await prisma.formula.findMany({ where: { deletedAt: null, ...(a.busca ? { OR: [{ name: contains(a.busca) }, { description: contains(a.busca) }] } : {}) }, include: { subject: true }, take: lim(a.limite, 20), orderBy: { name: 'asc' } });
      return rows.length ? rows.map((f) => `- ${f.kind} · ${f.subject?.name ?? ''} · ${f.name}${f.latex ? `: $${f.latex}$` : ''}${f.whenToUse ? ` — quando usar: ${cut(f.whenToUse, 160)}` : ''}`).join('\n') : 'Nenhuma fórmula encontrada.';
    },
  },
  {
    name: 'resumo_estudos',
    description: 'Visão geral: aulas, revisões pendentes/atrasadas, questões resolvidas, taxa de acerto por matéria e simulados.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => {
      const t = today();
      const [lessons, pending, overdue, simulados, attempts] = await Promise.all([
        prisma.lesson.count({ where: { deletedAt: null } }),
        prisma.review.count({ where: { status: { not: 'DONE' }, lesson: { deletedAt: null } } }),
        prisma.review.count({ where: { status: { not: 'DONE' }, scheduledDate: { lt: t }, lesson: { deletedAt: null } } }),
        prisma.simulado.count({ where: { status: 'READY' } }),
        prisma.attempt.findMany({ where: { status: 'FINISHED', isCorrect: { not: null } }, select: { isCorrect: true, question: { select: { subject: { select: { name: true } } } } } }),
      ]);
      const by = new Map();
      for (const x of attempts) { const k = x.question.subject?.name ?? 'Sem matéria'; const c = by.get(k) ?? { ok: 0, n: 0 }; c.n++; if (x.isCorrect) c.ok++; by.set(k, c); }
      return [`Hoje: ${t}`, `Aulas: ${lessons} · Revisões pendentes: ${pending} (atrasadas: ${overdue}) · Simulados prontos: ${simulados}`, `Questões respondidas: ${attempts.length}`, ...[...by.entries()].map(([k, c]) => `- ${k}: ${c.ok}/${c.n} (${Math.round((100 * c.ok) / c.n)}%)`)].join('\n');
    },
  },
];

const send = (msg) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`);

async function handle(req) {
  const { id, method, params } = req;
  if (id === undefined) return; // notificação (ex.: notifications/initialized)
  try {
    if (method === 'initialize') return send({ id, result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'central-de-estudos', version: '1.0.0' } } });
    if (method === 'ping') return send({ id, result: {} });
    if (method === 'tools/list') return send({ id, result: { tools: TOOLS.map(({ run, ...t }) => ({ ...t, annotations: { readOnlyHint: true } })) } });
    if (method === 'tools/call') {
      const tool = TOOLS.find((x) => x.name === params?.name);
      if (!tool) return send({ id, error: { code: -32602, message: `Ferramenta desconhecida: ${params?.name}` } });
      try {
        const text = await tool.run(params?.arguments ?? {});
        return send({ id, result: { content: [{ type: 'text', text: cut(String(text), 24000) }] } });
      } catch (e) {
        return send({ id, result: { isError: true, content: [{ type: 'text', text: `Erro: ${e.message}` }] } });
      }
    }
    return send({ id, error: { code: -32601, message: `Método não suportado: ${method}` } });
  } catch (e) {
    return send({ id, error: { code: -32603, message: e.message } });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => { if (!line.trim()) return; try { void handle(JSON.parse(line)); } catch { /* linha inválida */ } });
rl.on('close', async () => { await prisma.$disconnect(); process.exit(0); });
