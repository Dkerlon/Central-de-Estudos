import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { ApiError } from '../http';

/**
 * Ponte com o Claude CLI instalado neste computador (`claude -p`, modo headless).
 * Usa a sessão/assinatura já logada no CLI — nenhuma chave de API é necessária.
 *
 * Custo: um `claude -p` "puro" carrega TODAS as skills/MCPs/plugins do usuário (~180 mil tokens
 * por chamada). Os parâmetros abaixo isolam a chamada (~1 mil tokens): sem skills, sem settings,
 * sem MCP (exceto o nosso, quando pedido), sem ferramentas nativas, prompt de sistema próprio.
 */

export const AI_MODELS = ['haiku', 'sonnet', 'opus'] as const;
export const AI_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiModel = (typeof AI_MODELS)[number];
export type AiEffort = (typeof AI_EFFORTS)[number];

export type RunOpts = {
  prompt: string;
  system: string;
  model?: AiModel;
  effort?: AiEffort;
  /** JSON Schema: o CLI valida e devolve `structured`. */
  schema?: object;
  /** Continua uma conversa já criada (id devolvido em `sessionId`). */
  resume?: string;
  /** Persiste a sessão em disco (necessário para `resume`). */
  persist?: boolean;
  /** Arquivos (imagens, PDFs, textos) que o Claude pode ler com a ferramenta Read. Caminhos absolutos. */
  files?: string[];
  /** Libera as ferramentas de leitura do MCP "central" (aulas, revisões, questões…). */
  data?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type RunResult = { text: string; structured: unknown; sessionId: string; costUsd: number };
export type StreamEvent =
  | { type: 'session'; id: string }
  | { type: 'delta'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'done'; text: string; sessionId: string; costUsd: number };

export type Runner = {
  run(o: RunOpts): Promise<RunResult>;
  stream(o: RunOpts): AsyncGenerator<StreamEvent>;
};

const ROOT = process.cwd();
const WORK_DIR = path.join(os.tmpdir(), 'central-claude');

export function claudeBin(): string {
  return process.env.CLAUDE_BIN || 'claude';
}

/** DATABASE_URL relativa ("file:./dev.db") é resolvida a partir da pasta prisma/. */
export function absoluteDbUrl(url = process.env.DATABASE_URL ?? 'file:./dev.db'): string {
  const m = /^file:(.+)$/.exec(url);
  if (!m) return url;
  const p = m[1];
  return `file:${path.isAbsolute(p) ? p : path.resolve(ROOT, 'prisma', p)}`;
}

function ensureWorkDir() {
  fs.mkdirSync(WORK_DIR, { recursive: true });
  const empty = path.join(WORK_DIR, 'mcp-empty.json');
  const central = path.join(WORK_DIR, 'mcp-central.json');
  fs.writeFileSync(empty, JSON.stringify({ mcpServers: {} }));
  fs.writeFileSync(
    central,
    JSON.stringify({
      mcpServers: {
        central: { command: process.execPath, args: [path.join(ROOT, 'scripts', 'mcp-central.mjs')], env: { DATABASE_URL: absoluteDbUrl() } },
      },
    }),
  );
  return { empty, central };
}

/** Argumentos do CLI (função pura: testável sem executar nada). */
export function buildArgs(o: RunOpts, stream: boolean, mcpFiles: { empty: string; central: string }): string[] {
  const a = ['-p', '--model', o.model ?? 'sonnet', '--effort', o.effort ?? 'medium', '--tools', o.files?.length ? 'Read' : '', '--disable-slash-commands', '--setting-sources', '', '--strict-mcp-config', '--mcp-config', o.data ? mcpFiles.central : mcpFiles.empty, '--system-prompt', o.system];
  const allowed = [o.data ? 'mcp__central' : '', o.files?.length ? 'Read' : ''].filter(Boolean);
  if (allowed.length) a.push('--allowedTools', ...allowed);
  if (o.files?.length) a.push('--add-dir', ...new Set(o.files.map((f) => path.dirname(f))));
  if (o.schema) a.push('--json-schema', JSON.stringify(o.schema));
  if (o.resume) a.push('--resume', o.resume);
  if (!o.persist && !o.resume) a.push('--no-session-persistence');
  if (stream) a.push('--output-format', 'stream-json', '--verbose', '--include-partial-messages');
  else a.push('--output-format', 'json');
  return a;
}

// ---------- fila: no máximo N chamadas simultâneas ----------
const MAX_CONCURRENT = 2;
let active = 0;
const waiting: (() => void)[] = [];
async function acquire() {
  if (active < MAX_CONCURRENT) { active++; return; }
  await new Promise<void>((r) => waiting.push(r));
  active++;
}
function release() {
  active--;
  waiting.shift()?.();
}

function launch(o: RunOpts, stream: boolean): { child: ChildProcess; stderr: () => string; dispose: () => void } {
  const files = ensureWorkDir();
  const child = spawn(claudeBin(), buildArgs(o, stream, files), { cwd: WORK_DIR, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let err = '';
  child.stderr?.on('data', (d) => { err += String(d); if (err.length > 8000) err = err.slice(-8000); });
  const kill = () => { if (!child.killed) child.kill(); };
  const timer = setTimeout(() => { timedOut = true; kill(); }, o.timeoutMs ?? 600_000);
  let timedOut = false;
  const onAbort = () => kill();
  o.signal?.addEventListener('abort', onAbort);
  const dispose = () => { clearTimeout(timer); o.signal?.removeEventListener('abort', onAbort); kill(); };
  child.stdin?.on('error', () => undefined);
  child.stdin?.end(o.prompt);
  return {
    child,
    stderr: () => (timedOut ? 'Tempo esgotado.' : err.trim()),
    dispose,
  };
}

function spawnError(e: unknown): ApiError {
  if ((e as NodeJS.ErrnoException)?.code === 'ENOENT') return new ApiError(503, 'Claude CLI não encontrado neste computador. Instale-o e faça login (comando "claude"), ou defina CLAUDE_BIN.');
  return new ApiError(502, `Falha ao iniciar o Claude CLI: ${(e as Error).message}`);
}

function cliFailure(stderr: string, fallback: string): ApiError {
  const msg = stderr || fallback;
  if (/login|auth|credential|401|unauthor/i.test(msg)) return new ApiError(401, 'O Claude CLI não está logado. Abra um terminal e execute "claude" para entrar.');
  if (/rate|limit|quota|overload|usage/i.test(msg)) return new ApiError(429, `Limite de uso do Claude atingido: ${msg.slice(0, 200)}`);
  return new ApiError(502, `O Claude CLI falhou: ${msg.slice(0, 300)}`);
}

async function realRun(o: RunOpts): Promise<RunResult> {
  await acquire();
  const l = launch(o, false);
  try {
    let out = '';
    l.child.stdout?.on('data', (d) => { out += String(d); });
    const code = await new Promise<number | null>((res, rej) => { l.child.once('error', rej); l.child.once('close', res); });
    if (o.signal?.aborted) throw new ApiError(499, 'Cancelado.');
    let j: { is_error?: boolean; result?: string; structured_output?: unknown; session_id?: string; total_cost_usd?: number; subtype?: string } | null = null;
    try { j = JSON.parse(out.trim().split('\n').pop() ?? ''); } catch { /* saída inválida */ }
    if (!j) throw cliFailure(l.stderr(), `Saída inesperada do CLI (código ${code}).`);
    if (j.is_error) throw cliFailure(String(j.result ?? l.stderr()), `Erro do CLI (${j.subtype ?? code}).`);
    return { text: String(j.result ?? ''), structured: j.structured_output ?? null, sessionId: j.session_id ?? '', costUsd: j.total_cost_usd ?? 0 };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw spawnError(e);
  } finally {
    l.dispose();
    release();
  }
}

async function* realStream(o: RunOpts): AsyncGenerator<StreamEvent> {
  await acquire();
  const l = launch(o, true);
  try {
    const rl = readline.createInterface({ input: l.child.stdout!, crlfDelay: Infinity });
    const failed = new Promise<never>((_, rej) => l.child.once('error', rej));
    failed.catch(() => undefined);
    let text = '';
    let finished = false;
    for await (const line of rl) {
      let j: { type?: string; session_id?: string; subtype?: string; event?: { type?: string; delta?: { type?: string; text?: string }; content_block?: { type?: string; name?: string } }; is_error?: boolean; result?: string; total_cost_usd?: number };
      try { j = JSON.parse(line); } catch { continue; }
      if (j.type === 'system' && j.subtype === 'init' && j.session_id) yield { type: 'session', id: j.session_id };
      else if (j.type === 'stream_event') {
        const ev = j.event;
        if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) { text += ev.delta.text; yield { type: 'delta', text: ev.delta.text }; }
        else if (ev?.type === 'content_block_start' && ev.content_block?.type === 'tool_use' && ev.content_block.name) yield { type: 'tool', name: ev.content_block.name };
      } else if (j.type === 'result') {
        finished = true;
        if (j.is_error) throw cliFailure(String(j.result ?? l.stderr()), 'Erro do CLI.');
        yield { type: 'done', text: text || String(j.result ?? ''), sessionId: j.session_id ?? '', costUsd: j.total_cost_usd ?? 0 };
      }
    }
    if (!finished) {
      if (o.signal?.aborted) return;
      throw cliFailure(l.stderr(), 'O Claude CLI terminou sem resposta.');
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw spawnError(e);
  } finally {
    l.dispose();
    release();
  }
}

let runner: Runner = { run: realRun, stream: realStream };
/** Somente testes: troca a execução real por uma simulada. */
export function setRunner(r: Runner | null) {
  runner = r ?? { run: realRun, stream: realStream };
}
export const runClaude = (o: RunOpts) => runner.run(o);
export const streamClaude = (o: RunOpts) => runner.stream(o);

/** Extrai e valida o objeto estruturado (cai para o texto, caso o modelo tenha respondido em JSON puro). */
export function structuredOf<T>(r: RunResult): T {
  if (r.structured && typeof r.structured === 'object') return r.structured as T;
  try {
    const t = r.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
    return JSON.parse(t) as T;
  } catch {
    throw new ApiError(502, 'O Claude devolveu uma resposta fora do formato esperado. Tente novamente.');
  }
}

let statusCache: { at: number; value: { available: boolean; version: string; error?: string } } | null = null;
/** Verifica se o CLI existe (cache de 60 s). Não gasta tokens. */
export async function cliStatus(): Promise<{ available: boolean; version: string; error?: string }> {
  if (statusCache && Date.now() - statusCache.at < 60_000) return statusCache.value;
  const value = await new Promise<{ available: boolean; version: string; error?: string }>((res) => {
    try {
      const c = spawn(claudeBin(), ['--version'], { windowsHide: true });
      let out = '';
      c.stdout.on('data', (d) => { out += String(d); });
      c.on('error', () => res({ available: false, version: '', error: 'Claude CLI não encontrado.' }));
      c.on('close', (code) => res(code === 0 ? { available: true, version: out.trim() } : { available: false, version: '', error: 'Claude CLI não respondeu.' }));
    } catch {
      res({ available: false, version: '', error: 'Claude CLI não encontrado.' });
    }
  });
  statusCache = { at: Date.now(), value };
  return value;
}

/** Verifica o login do CLI (`claude auth status`, JSON). Não gasta tokens e não expõe e-mail/credenciais. */
export async function cliAuth(): Promise<{ loggedIn: boolean; method: string; error?: string }> {
  return new Promise((res) => {
    try {
      const c = spawn(claudeBin(), ['auth', 'status'], { windowsHide: true });
      let out = '';
      const t = setTimeout(() => { c.kill(); res({ loggedIn: false, method: '', error: 'O Claude CLI não respondeu a tempo.' }); }, 20_000);
      c.stdout.on('data', (d) => { out += String(d); });
      c.on('error', () => { clearTimeout(t); res({ loggedIn: false, method: '', error: 'Claude CLI não encontrado.' }); });
      c.on('close', () => {
        clearTimeout(t);
        try {
          const j = JSON.parse(out.trim()) as { loggedIn?: boolean; authMethod?: string };
          res(j.loggedIn ? { loggedIn: true, method: String(j.authMethod ?? '') } : { loggedIn: false, method: '', error: 'O Claude CLI não está logado. Abra um terminal e execute "claude" para entrar.' });
        } catch {
          res({ loggedIn: false, method: '', error: 'Não foi possível ler o estado de login do Claude CLI.' });
        }
      });
    } catch {
      res({ loggedIn: false, method: '', error: 'Claude CLI não encontrado.' });
    }
  });
}

export function parseModel(v: unknown, fallback: AiModel): AiModel {
  return (AI_MODELS as readonly string[]).includes(v as string) ? (v as AiModel) : fallback;
}
export function parseEffort(v: unknown, fallback: AiEffort): AiEffort {
  return (AI_EFFORTS as readonly string[]).includes(v as string) ? (v as AiEffort) : fallback;
}
