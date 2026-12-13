'use client';
import useSWR, { mutate, type SWRConfiguration } from 'swr';
import { todayLocal } from './dates';

export class ApiErr extends Error {
  constructor(message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: { 'x-today': todayLocal(), ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    cache: 'no-store',
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* resposta não-JSON */ }
  if (!res.ok) {
    const d = data as { error?: string; details?: unknown } | null;
    throw new ApiErr(d?.error ?? `Falha na requisição (${res.status}).`, res.status, d?.details);
  }
  return data as T;
}

export const fetcher = <T,>(url: string) => api<T>(url);

export function useApi<T>(key: string | null, config?: SWRConfiguration<T>) {
  return useSWR<T>(key, fetcher<T>, { revalidateOnFocus: true, keepPreviousData: true, ...config });
}

/** Revalida todos os dados em tela após uma escrita (dashboard, calendário, listas…). */
export const refreshAll = () => mutate(() => true, undefined, { revalidate: true });

export function qsOf(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== false) sp.set(k, v === true ? '1' : String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export async function uploadImage(file: Blob, name: string, refs: { questionId?: string; attemptId?: string; lessonId?: string } = {}) {
  const form = new FormData();
  form.append('file', file, name);
  for (const [k, v] of Object.entries(refs)) if (v) form.append(k, v);
  return api<{ id: string; url: string }>('/api/attachments', { form });
}
