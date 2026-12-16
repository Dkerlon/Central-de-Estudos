'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowLeft, Check, Clock, X } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { formatDuration } from '@/lib/dates';
import { Badge, Button, Card, ErrorState, Input, PageHeader, Skeleton, useConfirm } from '@/components/ui';
import { RichView } from '@/components/editor';
import { MathText } from '@/components/math';

type Prova = { id: string; title: string; minutes: number; items: { n: number; id: string; subject: string | null; statementHtml: string; options: { label: string; text: string }[] }[] };
type Result = {
  total: number; hits: number; blank: number; elapsedMs: number; score: number | null;
  byArea: { area: string; total: number; correct: number; blank: number; score: number | null }[];
  rows: { n: number; id: string; title: string; subject: string | null; picked: string | null; correct: string | null; ok: boolean; justification: string }[];
};
type Saved = { endsAt: number; startedAt: number; answers: Record<string, string | null> };

const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function ProvaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params);
  const key = `prova-${id}`;
  const confirm = useConfirm();
  const { data: p, error } = useApi<Prova>(`/api/simulados/${id}/prova`, { revalidateOnFocus: false });
  const [minutes, setMinutes] = React.useState('');
  const [run, setRun] = React.useState<Saved | null>(null);
  const [now, setNow] = React.useState(Date.now());
  const [result, setResult] = React.useState<Result | null>(null);
  const [sending, setSending] = React.useState(false);
  const sent = React.useRef(false);

  React.useEffect(() => { try { const r = localStorage.getItem(key); if (r) setRun(JSON.parse(r) as Saved); } catch { /* ignora */ } }, [key]);
  React.useEffect(() => { if (run && !result) { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); } }, [run, result]);
  const persist = (r: Saved | null) => { setRun(r); if (r) localStorage.setItem(key, JSON.stringify(r)); else localStorage.removeItem(key); };

  const submit = React.useCallback(async (r: Saved) => {
    if (sent.current) return;
    sent.current = true; setSending(true);
    try {
      const res = await api<Result>(`/api/simulados/${id}/prova`, { body: { answers: r.answers, elapsedMs: Math.min(Date.now(), r.endsAt) - r.startedAt } });
      localStorage.removeItem(key); setResult(res); void refreshAll();
    } catch (e) { sent.current = false; toast.error((e as Error).message); } finally { setSending(false); }
  }, [id, key]);
  React.useEffect(() => { if (run && !result && now >= run.endsAt) void submit(run); }, [now, run, result, submit]);

  if (error) return <ErrorState message={error.message} />;
  if (!p) return <Skeleton className="h-96" />;
  const back = <Link href={`/simulados/${id}`} className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Voltar ao simulado</Link>;

  if (result) {
    return (
      <>
        <PageHeader back={back} title="Resultado da prova" subtitle={`${p.title} · tempo usado ${formatDuration(result.elapsedMs)}`} />
        <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Card className="p-4"><div className="text-[12px] text-muted uppercase">Acertos</div><div className="text-[28px] font-semibold">{result.hits}<span className="text-[14px] text-muted"> / {result.total}</span></div><div className="text-[12px] text-muted">{result.blank} em branco</div></Card>
          <Card className="p-4"><div className="text-[12px] text-muted uppercase">Nota estimada</div><div className="text-[28px] font-semibold">{result.score}</div><div className="text-[11.5px] text-muted">aproximação linear, sem TRI</div></Card>
          {result.byArea.map((a) => <Card key={a.area} className="p-4"><div className="text-[12px] text-muted uppercase">{a.area}</div><div className="text-[22px] font-semibold">{a.correct}<span className="text-[13px] text-muted"> / {a.total}</span></div><div className="text-[12px] text-muted">≈ {a.score}</div></Card>)}
        </div>
        <div className="space-y-2">
          {result.rows.map((r) => (
            <Card key={r.id} className="p-3">
              <div className="flex items-center gap-2 text-[13.5px]">
                <span className="w-6 font-semibold text-muted">{r.n}</span>{r.ok ? <Check className="h-4 w-4 text-success" /> : <X className="h-4 w-4 text-danger" />}
                <span className="min-w-0 flex-1 truncate">{r.title}</span><Badge>{r.subject}</Badge>
                <span className="text-[12.5px] text-muted">você: <b>{r.picked ?? '—'}</b> · gabarito: <b>{r.correct}</b></span>
                <Link href={`/questoes/${r.id}`} className="text-[12.5px] text-primary">Ver resolução</Link>
              </div>
            </Card>
          ))}
        </div>
        <p className="mt-3 text-[12.5px] text-muted">As questões erradas já entraram no Treino do dia e voltam para revisão.</p>
      </>
    );
  }

  if (!run) {
    const m = minutes || String(p.minutes);
    return (
      <>
        <PageHeader back={back} title="Modo prova" subtitle={`${p.title} · ${p.items.length} questões`} />
        <Card className="max-w-xl space-y-3 p-5 text-[13.5px]">
          <p>Como no ENEM: cronômetro regressivo, sem gabarito durante a prova e correção só no final, com resultado por área. Questões em branco contam como erro. Se o tempo acabar, a prova é enviada sozinha.</p>
          <div className="flex items-center gap-2"><Clock className="h-4 w-4 text-muted" /> Tempo (minutos): <Input type="number" min={5} max={600} value={m} onChange={(e) => setMinutes(e.target.value)} className="w-24" /><span className="text-[12px] text-muted">sugerido: {p.minutes} min</span></div>
          <Button variant="primary" onClick={() => { const t = Date.now(); persist({ startedAt: t, endsAt: t + Math.max(5, Number(m) || p.minutes) * 60_000, answers: {} }); }}>Iniciar prova</Button>
        </Card>
      </>
    );
  }

  const left = run.endsAt - now;
  const answered = Object.values(run.answers).filter(Boolean).length;
  const setAns = (qid: string, label: string | null) => persist({ ...run, answers: { ...run.answers, [qid]: label } });
  const finish = async () => {
    const blank = p.items.length - answered;
    if (await confirm({ title: 'Entregar a prova?', description: blank ? `${blank} questão(ões) em branco contam como erro.` : 'Todas as questões foram respondidas.', confirmLabel: 'Entregar' })) void submit(run);
  };
  return (
    <>
      <div className="sticky top-0 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-3 border-b border-border bg-bg/95 px-4 py-2 backdrop-blur">
        <span className={`font-mono text-[20px] font-semibold tabular-nums ${left < 300_000 ? 'text-danger' : ''}`}>{clock(left)}</span>
        <span className="text-[13px] text-muted">{answered}/{p.items.length} respondidas</span>
        <div className="flex flex-1 flex-wrap gap-1">{p.items.map((it) => <a key={it.id} href={`#q${it.n}`} className={`h-6 w-6 rounded text-center text-[11px] leading-6 ${run.answers[it.id] ? 'bg-primary text-primary-fg' : 'bg-subtle text-muted'}`}>{it.n}</a>)}</div>
        <Button variant="primary" loading={sending} onClick={finish}>Entregar</Button>
      </div>
      <div className="space-y-4">
        {p.items.map((it) => (
          <Card key={it.id} id={`q${it.n}`} className="scroll-mt-20 space-y-3 p-4">
            <div className="flex items-center gap-2"><span className="text-[14px] font-semibold">Questão {it.n}</span></div>
            <RichView html={it.statementHtml} />
            <div className="space-y-1.5">
              {it.options.map((o) => {
                const on = run.answers[it.id] === o.label;
                return (
                  <button key={o.label} type="button" onClick={() => setAns(it.id, on ? null : o.label)} className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left text-[14px] ${on ? 'border-primary bg-primary-soft' : 'border-border hover:bg-subtle'}`}>
                    <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] font-semibold ${on ? 'border-primary bg-primary text-primary-fg' : 'border-border-strong'}`}>{o.label}</span>
                    <span className="min-w-0 flex-1"><MathText text={o.text} /></span>
                  </button>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
