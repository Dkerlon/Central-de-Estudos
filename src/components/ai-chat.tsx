'use client';
import * as React from 'react';
import { Eye, Database, Eraser, Send, Sparkles, Square, X } from 'lucide-react';
import { todayLocal } from '@/lib/dates';
import { useApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button, Select, Spinner, Switch } from './ui';
import { Md } from './markdown';

type Msg = { id: number; role: 'user' | 'assistant'; text: string; tools?: string[]; error?: string };
type Stored = { messages: Msg[]; sessionId: string | null; model: string; effort: string; useScreen: boolean; useData: boolean };

export const AI_MODEL_OPTIONS = [
  { value: 'haiku', label: 'Haiku — rápido' },
  { value: 'sonnet', label: 'Sonnet — equilibrado' },
  { value: 'opus', label: 'Opus — mais capaz' },
];
export const AI_EFFORT_OPTIONS = [
  { value: 'low', label: 'Baixo' }, { value: 'medium', label: 'Médio' }, { value: 'high', label: 'Alto' }, { value: 'xhigh', label: 'Muito alto' }, { value: 'max', label: 'Máximo' },
];

const KEY = 'ai-chat-v1';
const DEFAULTS: Stored = { messages: [], sessionId: null, model: 'sonnet', effort: 'medium', useScreen: true, useData: true };
const load = (): Stored => { try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Stored>) }; } catch { return DEFAULTS; } };
const save = (s: Stored) => { try { localStorage.setItem(KEY, JSON.stringify({ ...s, messages: s.messages.slice(-60) })); } catch { /* ignore */ } };

const TOOL_LABELS: Record<string, string> = { listar_aulas: 'consultando aulas', ler_aula: 'lendo a aula', listar_revisoes: 'consultando revisões', ler_revisao: 'lendo a revisão', buscar_questoes: 'buscando questões', ler_questao: 'lendo a questão', listar_formulas: 'consultando fórmulas', resumo_estudos: 'vendo seu resumo geral' };
const toolLabel = (n: string) => TOOL_LABELS[n.replace(/^mcp__central__/, '')] ?? 'consultando seus dados';

const SUGGESTIONS = ['Explique o que estou vendo nesta tela', 'Resuma esta página em tópicos curtos', 'Quais revisões estão atrasadas?', 'Me dê uma dica para fixar este conteúdo'];

/** Texto visível da página (área principal) + trecho selecionado, para o Claude "ver" a tela. */
function captureScreen(selection: string) {
  const main = document.querySelector('main');
  const raw = (main as HTMLElement | null)?.innerText ?? document.body.innerText ?? '';
  const text = raw.replace(/\n{3,}/g, '\n\n').trim();
  return { path: location.pathname + location.search, title: document.title, text: text.length > 12000 ? `${text.slice(0, 12000)}\n…(página truncada)` : text, selection: selection.slice(0, 4000) };
}

export function AiChat() {
  const [open, setOpen] = React.useState(false);
  const [st, setSt] = React.useState<Stored>(DEFAULTS);
  const [hydrated, setHydrated] = React.useState(false);
  const [input, setInput] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState('');
  const abort = React.useRef<AbortController | null>(null);
  const panel = React.useRef<HTMLElement>(null);
  const endRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const lastSel = React.useRef('');
  const nextId = React.useRef(1);
  const { data: cli } = useApi<{ available: boolean; version: string; error?: string }>(open ? '/api/ai/status' : null);

  React.useEffect(() => { const s = load(); setSt(s); nextId.current = Math.max(0, ...s.messages.map((m) => m.id)) + 1; setHydrated(true); }, []);
  React.useEffect(() => { if (hydrated) save(st); }, [st, hydrated]);

  React.useEffect(() => {
    const toggle = () => setOpen((o) => !o);
    const openWith = (e: Event) => { setOpen(true); const p = (e as CustomEvent<{ prompt?: string }>).detail?.prompt; if (p) setInput(p); };
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); setOpen((o) => !o); } };
    const sel = () => {
      const s = window.getSelection();
      const t = s?.toString().trim() ?? '';
      if (t && !panel.current?.contains(s?.anchorNode ?? null)) lastSel.current = t;
    };
    window.addEventListener('ai-chat:toggle', toggle);
    window.addEventListener('ai-chat:open', openWith);
    document.addEventListener('keydown', key);
    document.addEventListener('selectionchange', sel);
    return () => { window.removeEventListener('ai-chat:toggle', toggle); window.removeEventListener('ai-chat:open', openWith); document.removeEventListener('keydown', key); document.removeEventListener('selectionchange', sel); };
  }, []);

  React.useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 50); }, [open]);
  React.useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [st.messages, status, open]);

  const patch = (p: Partial<Stored>) => setSt((s) => ({ ...s, ...p }));
  const update = (id: number, f: (m: Msg) => Msg) => setSt((s) => ({ ...s, messages: s.messages.map((m) => (m.id === id ? f(m) : m)) }));

  const send = async (override?: string) => {
    const message = (override ?? input).trim();
    if (!message || busy) return;
    const uid = nextId.current++;
    const aid = nextId.current++;
    const sel = lastSel.current;
    lastSel.current = '';
    setInput('');
    setBusy(true);
    setStatus('pensando…');
    setSt((s) => ({ ...s, messages: [...s.messages, { id: uid, role: 'user', text: message }, { id: aid, role: 'assistant', text: '' }] }));
    const ac = new AbortController();
    abort.current = ac;
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-today': todayLocal() },
        body: JSON.stringify({ message, model: st.model, effort: st.effort, sessionId: st.sessionId, data: st.useData, screen: st.useScreen ? captureScreen(sel) : null }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error ?? `Falha na requisição (${res.status}).`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const ev = /^event: (\w+)/.exec(chunk)?.[1];
          const data = /^data: (.*)$/m.exec(chunk)?.[1];
          if (!ev || !data) continue;
          const d = JSON.parse(data) as { id?: string; text?: string; name?: string; message?: string; sessionId?: string };
          if (ev === 'session' && d.id) patch({ sessionId: d.id });
          else if (ev === 'delta') { setStatus(''); update(aid, (m) => ({ ...m, text: m.text + (d.text ?? '') })); }
          else if (ev === 'tool' && d.name) { setStatus(toolLabel(d.name) + '…'); update(aid, (m) => ({ ...m, tools: [...new Set([...(m.tools ?? []), toolLabel(d.name!)])] })); }
          else if (ev === 'done' && d.sessionId) patch({ sessionId: d.sessionId });
          else if (ev === 'error') update(aid, (m) => ({ ...m, error: d.message ?? 'Erro desconhecido.' }));
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') update(aid, (m) => ({ ...m, error: (e as Error).message }));
    } finally {
      setBusy(false);
      setStatus('');
      abort.current = null;
    }
  };

  const clear = () => { abort.current?.abort(); patch({ messages: [], sessionId: null }); };

  if (!open) return null;
  return (
    <aside ref={panel} data-ai-chat className="anim-pop fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-card shadow-2xl sm:w-[460px]" aria-label="Chat com o Claude">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-soft text-primary"><Sparkles className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">Claude</div><div className="truncate text-[11.5px] text-muted">{cli && !cli.available ? cli.error : 'Vê a tela atual · Ctrl J abre e fecha'}</div></div>
        <button onClick={clear} className="rounded-md p-1.5 text-muted hover:bg-subtle" title="Nova conversa" aria-label="Nova conversa"><Eraser className="h-4 w-4" /></button>
        <button onClick={() => setOpen(false)} className="rounded-md p-1.5 text-muted hover:bg-subtle" aria-label="Fechar chat"><X className="h-4 w-4" /></button>
      </div>

      <div className="space-y-2 border-b border-border px-4 py-2.5">
        <div className="grid grid-cols-2 gap-2">
          <Select aria-label="Modelo" value={st.model} onChange={(e) => patch({ model: e.target.value })} className="h-8 text-[12.5px]">{AI_MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
          <Select aria-label="Esforço de raciocínio" value={st.effort} onChange={(e) => patch({ effort: e.target.value })} className="h-8 text-[12.5px]">{AI_EFFORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>Esforço: {o.label}</option>)}</Select>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Switch checked={st.useScreen} onChange={(v) => patch({ useScreen: v })} label={<span className="inline-flex items-center gap-1 text-[12.5px]"><Eye className="h-3.5 w-3.5" /> Ver a tela</span>} />
          <Switch checked={st.useData} onChange={(v) => patch({ useData: v })} label={<span className="inline-flex items-center gap-1 text-[12.5px]"><Database className="h-3.5 w-3.5" /> Consultar meus dados</span>} />
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {st.messages.length === 0 ? (
          <div className="space-y-3 py-6 text-center">
            <p className="text-[13.5px] text-muted">Pergunte qualquer coisa. Com “Ver a tela” ligado, eu leio o que você está vendo agora.</p>
            <div className="flex flex-col gap-1.5">{SUGGESTIONS.map((s) => <button key={s} onClick={() => void send(s)} className="rounded-lg border border-border px-3 py-2 text-left text-[13px] hover:border-primary/50 hover:bg-subtle">{s}</button>)}</div>
          </div>
        ) : st.messages.map((m) => (
          <div key={m.id} className={cn('flex', m.role === 'user' && 'justify-end')}>
            <div className={cn('max-w-[92%] rounded-2xl px-3.5 py-2', m.role === 'user' ? 'bg-primary text-primary-fg' : 'bg-subtle')}>
              {m.role === 'user' ? <p className="text-[13.5px] whitespace-pre-wrap">{m.text}</p> : (
                <>
                  {m.tools && m.tools.length > 0 && <div className="mb-1 flex flex-wrap gap-1">{m.tools.map((t) => <span key={t} className="rounded bg-card px-1.5 py-px text-[11px] text-muted">{t}</span>)}</div>}
                  {m.text ? <Md text={m.text} /> : !m.error && <span className="inline-flex items-center gap-2 text-[13px] text-muted"><Spinner /> {status || 'pensando…'}</span>}
                  {m.error && <p className="mt-1 text-[13px] text-danger" role="alert">{m.error}</p>}
                </>
              )}
            </div>
          </div>
        ))}
        {busy && st.messages.at(-1)?.text && status && <p className="flex items-center gap-2 text-[12px] text-muted"><Spinner /> {status}</p>}
        <div ref={endRef} />
      </div>

      <form className="border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <div className="flex items-end gap-2">
          <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} rows={2} placeholder="Pergunte sobre a tela, uma questão, um conceito…" aria-label="Mensagem" onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} className="max-h-40 min-h-[44px] flex-1 resize-none rounded-lg border border-border bg-card px-3 py-2 text-[14px] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20" />
          {busy ? <Button variant="outline" size="icon" onClick={() => abort.current?.abort()} aria-label="Parar"><Square className="h-4 w-4" /></Button> : <Button variant="primary" size="icon" type="submit" disabled={!input.trim()} aria-label="Enviar"><Send className="h-4 w-4" /></Button>}
        </div>
        <p className="mt-1.5 text-[11px] text-muted">Enter envia · Shift+Enter quebra linha. Usa o Claude instalado neste computador.</p>
      </form>
    </aside>
  );
}
