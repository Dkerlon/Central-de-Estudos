'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { CheckCircle2, CircleAlert, FlaskConical, RefreshCw } from 'lucide-react';
import { api, useApi } from '@/lib/api';
import { Button, Spinner } from './ui';

type Check = { installed: boolean; version: string; loggedIn: boolean; method: string; error: string; hint: string };

/** Diagnóstico do Claude CLI: instalado → acessível pelo backend → autenticado → geração de teste. */
export function ClaudeCliCheck() {
  const { data, isLoading, mutate, isValidating } = useApi<Check>('/api/flashcards/claude', { revalidateOnFocus: false });
  const [test, setTest] = React.useState<{ ok: boolean; ms: number } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    try { setTest(await api<{ ok: boolean; ms: number }>('/api/flashcards/claude', { method: 'POST', body: {} })); } catch (e) { toast.error((e as Error).message); setTest({ ok: false, ms: 0 }); } finally { setBusy(false); }
  };

  const step = (ok: boolean | null, label: string, detail?: string) => (
    <li className="flex items-start gap-2.5 text-[13.5px]">
      {ok === null ? <Spinner className="mt-0.5 h-4 w-4" /> : ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />}
      <span><b>{label}</b>{detail && <span className="text-muted"> — {detail}</span>}</span>
    </li>
  );

  return (
    <div className="space-y-3">
      <p className="text-[12.5px] text-muted">Os flashcards são gerados pelo <b>Claude CLI</b> instalado neste computador, sempre pelo servidor do app (o navegador nunca executa comandos). Usa a sua conta já logada — nenhuma chave de API é necessária.</p>
      <ul className="space-y-2">
        {step(isLoading ? null : !!data?.installed, 'Instalado e acessível pelo servidor', data?.installed ? data.version : data?.error)}
        {step(isLoading ? null : data?.installed ? !!data.loggedIn : false, 'Autenticado', data?.loggedIn ? `conta ${data.method}` : data?.installed ? data.error : 'verifique a instalação primeiro')}
        {step(busy ? null : test ? test.ok : false, 'Geração de teste', busy ? 'gerando…' : test ? (test.ok ? `respondeu em ${(test.ms / 1000).toFixed(1)} s` : 'falhou') : 'ainda não executada')}
      </ul>
      {data && !data.installed || (data && !data.loggedIn) ? <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px]">{data?.hint}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" loading={isValidating} onClick={() => mutate()}><RefreshCw className="h-4 w-4" /> Verificar novamente</Button>
        <Button size="sm" variant="outline" loading={busy} disabled={!data?.installed || !data.loggedIn} onClick={runTest}><FlaskConical className="h-4 w-4" /> Executar geração de teste</Button>
      </div>
      <p className="text-[12px] text-muted">Para entrar: abra um terminal e execute <code className="rounded bg-subtle px-1">claude</code>, depois <code className="rounded bg-subtle px-1">/login</code>. Se o executável estiver fora do PATH, defina a variável de ambiente <code className="rounded bg-subtle px-1">CLAUDE_BIN</code> com o caminho completo e reinicie o app.</p>
    </div>
  );
}
