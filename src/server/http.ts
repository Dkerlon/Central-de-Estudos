import { NextResponse } from 'next/server';
import { ZodError, type ZodType } from 'zod';
import { isValidYmd, todayLocal } from '@/lib/dates';

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const notFound = (what = 'Registro') => new ApiError(404, `${what} não encontrado.`);

export function json<T>(data: T, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === 'number' ? { status: init } : init);
}

type Ctx<P> = { params: Promise<P> };

/** Envolve um handler com tratamento de erro padronizado (validação, 404, 500). */
export function handler<P = Record<string, string>>(fn: (req: Request, ctx: { params: P }) => Promise<Response>) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      assertSameOrigin(req);
      return await fn(req, { params: await ctx.params });
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message, details: e.details }, e.status);
      if (e instanceof ZodError) {
        const msg = e.issues.map((i) => `${i.path.join('.') || 'campo'}: ${i.message}`).join('; ');
        return json({ error: `Dados inválidos — ${msg}`, details: e.issues }, 400);
      }
      if (e instanceof SyntaxError) return json({ error: 'Corpo da requisição inválido (JSON malformado).' }, 400);
      console.error('[api]', req.method, req.url, e);
      return json({ error: 'Erro interno do servidor.' }, 500);
    }
  };
}

/** Proteção básica para operações de escrita: bloqueia requisições cross-site (CSRF). */
function assertSameOrigin(req: Request) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = req.headers.get('origin');
  if (!origin) return; // chamadas sem Origin (testes/curl) são locais
  const host = req.headers.get('host');
  try {
    if (new URL(origin).host !== host) throw new ApiError(403, 'Origem não permitida.');
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(403, 'Origem inválida.');
  }
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  return schema.parse(await req.json());
}

/** "Hoje" do usuário: cabeçalho x-today (data local do navegador) ou data local do servidor. */
export function getToday(req: Request): string {
  const h = req.headers.get('x-today');
  return isValidYmd(h) ? h : todayLocal();
}

export function qs(req: Request) {
  return new URL(req.url).searchParams;
}
