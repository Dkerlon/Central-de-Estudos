'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { CheckCircle2, Eye, PartyPopper, RotateCw, X } from 'lucide-react';
import { api, refreshAll } from '@/lib/api';
import { useSettings } from '@/lib/settings';
import { RATING_META, type VocabCard, type VocabSummary } from '@/lib/vocab';
import { cn } from '@/lib/utils';
import { Button, Spinner } from '@/components/ui';
import { resetFabClock } from '@/components/vocab-fab';

type Rating = 1 | 2 | 3 | 4;
type ReviewResp = { card: VocabCard; nextInMinutes: number; nextInDays: number; nextLabel: string };
/** Cards em passos de minutos que voltam em até 20 min reaparecem na mesma sessão (como no Anki). */
const REQUEUE_WITHIN_MIN = 20;

export default function ReviewPage() {
  const { settings, loaded } = useSettings();
  const max = Number(settings.vocabMaxPerSession) || 20;
  const [queue, setQueue] = React.useState<VocabCard[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [totalPending, setTotalPending] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [tally, setTally] = React.useState<Record<Rating, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const [reviews, setReviews] = React.useState(0);
  const [feedback, setFeedback] = React.useState<{ rating: Rating; text: string; k: number } | null>(null);
  const [revealed, setRevealed] = React.useState(false); // verso montado (só então o conteúdo existe no DOM)
  const [flipped, setFlipped] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [remaining, setRemaining] = React.useState<number | null>(null);
  const shownAt = React.useRef(0);
  const startedAt = React.useRef(Date.now());
  const started = React.useRef(false);

  const load = React.useCallback(async () => {
    try {
      setError(null);
      const s = await api<{ total: number; cards: VocabCard[] }>(`/api/vocab/session?max=${max}`);
      setQueue(s.cards);
      setTotal(s.cards.length);
      setTotalPending(s.total);
      startedAt.current = Date.now();
    } catch (e) { setError((e as Error).message); }
  }, [max]);

  React.useEffect(() => {
    if (!loaded || started.current) return;
    started.current = true;
    resetFabClock();
    void load();
  }, [loaded, load]);

  const current = queue?.[0];
  React.useEffect(() => { shownAt.current = Date.now(); }, [current?.id, current?.reps]);

  const reveal = React.useCallback(() => {
    if (!current || revealed) return;
    setRevealed(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setFlipped(true)));
  }, [current, revealed]);

  const rate = React.useCallback(async (rating: Rating) => {
    if (!current || !flipped || busy) return;
    setBusy(true);
    try {
      const r = await api<ReviewResp>(`/api/vocab/cards/${current.id}/review`, { body: { rating, expectedReps: current.reps, durationMs: Math.min(3_600_000, Date.now() - shownAt.current) } });
      setTally((t) => ({ ...t, [rating]: t[rating] + 1 }));
      setReviews((n) => n + 1);
      setFeedback({ rating, text: `${RATING_META[rating].label} · volta em ${r.nextLabel}`, k: Date.now() });
      const again = r.nextInDays === 0 && r.nextInMinutes <= REQUEUE_WITHIN_MIN;
      const rest = (queue ?? []).slice(1);
      const next = again ? [...rest, r.card] : rest;
      setFlipped(false);
      setRevealed(false);
      setQueue(next);
      if (next.length === 0) {
        resetFabClock();
        void refreshAll();
        api<VocabSummary>('/api/vocab/summary').then((s) => setRemaining(s.pending)).catch(() => setRemaining(null));
      }
    } catch (e) {
      const msg = (e as Error).message;
      toast.error(msg);
      if (/outra aba|já foi avaliado/i.test(msg)) { setFlipped(false); setRevealed(false); await load(); }
    } finally { setBusy(false); }
  }, [current, flipped, busy, queue, load]);

  // Atalhos: Espaço/Enter revela; 1–4 avaliam; Esc sai.
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { window.history.length > 1 ? window.history.back() : (window.location.href = '/vocabulario'); return; }
      if (!current) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(); return; }
      if (flipped && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); void rate(Number(e.key) as Rating); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [current, revealed, flipped, reveal, rate]);

  React.useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 1400);
    return () => clearTimeout(t);
  }, [feedback]);

  const uniqueLeft = new Set((queue ?? []).map((c) => c.id)).size;
  const progress = total > 0 ? Math.round(((total - uniqueLeft) / total) * 100) : 0;
  const done = queue !== null && queue.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-bg">
      <header className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 pt-4 sm:px-6">
        <Link href="/vocabulario" aria-label="Sair da revisão (Esc)" title="Sair (Esc)" className="rounded-lg p-2 text-muted hover:bg-subtle hover:text-fg"><X className="h-5 w-5" /></Link>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da sessão">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${done ? 100 : progress}%` }} />
        </div>
        <span className="min-w-14 text-right text-[13px] font-medium text-muted tabular-nums">{queue ? `${Math.min(total, total - uniqueLeft + (done ? 0 : 1))} / ${total}` : '—'}</span>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-6 sm:px-6">
        {error ? (
          <div className="text-center"><p className="mb-3 text-danger">{error}</p><Button onClick={load}>Tentar novamente</Button></div>
        ) : queue === null ? (
          <div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div>
        ) : done ? (
          <Summary total={reviews} tally={tally} ms={Date.now() - startedAt.current} remaining={remaining} onMore={() => { setTally({ 1: 0, 2: 0, 3: 0, 4: 0 }); setReviews(0); setQueue(null); void load(); }} />
        ) : current && (
          <>
            <div className="relative mb-3 h-8 text-center" aria-live="polite">
              {feedback && <span key={feedback.k} className={cn('anim-fade inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium', RATING_META[feedback.rating].chip)}><CheckCircle2 className="h-3.5 w-3.5" />{feedback.text}</span>}
            </div>
            <div className="flip-scene">
              <div className="flip-card" data-flipped={flipped}>
                <section className="flip-face flex min-h-[300px] flex-col items-center justify-center rounded-3xl border border-border bg-card p-8 text-center shadow-sm sm:min-h-[340px]" aria-hidden={flipped}>
                  <span className="mb-4 text-[11px] font-semibold tracking-[.14em] text-muted uppercase">{current.isNew ? 'Novo' : current.state === 'REVIEW' ? 'Revisão' : 'Aprendizagem'}</span>
                  <h1 className="text-[34px] leading-tight font-semibold tracking-tight break-words sm:text-[48px]">{current.front}</h1>
                </section>
                {revealed && (
                  <section className="flip-face flip-back flex min-h-[300px] flex-col justify-center gap-4 rounded-3xl border border-primary/30 bg-card p-6 shadow-sm sm:min-h-[340px] sm:p-8" aria-hidden={!flipped}>
                    <div className="text-center">
                      <div className="text-[13px] font-medium text-muted">{current.front}</div>
                      <p className="mt-2 text-[20px] leading-snug font-medium whitespace-pre-line sm:text-[22px]">{current.meaning}</p>
                    </div>
                    <div className="space-y-2.5 text-[14px]">
                      {current.example && <Info label="Exemplo"><em>“{current.example}”</em></Info>}
                      {current.synonyms && <Info label="Sinônimos">{current.synonyms}</Info>}
                      {current.antonyms && <Info label="Antônimos">{current.antonyms}</Info>}
                      {current.notes && <Info label="Observações">{current.notes}</Info>}
                    </div>
                  </section>
                )}
              </div>
            </div>

            <div className="mt-6 min-h-[112px]">
              {!revealed ? (
                <div className="flex flex-col items-center gap-2">
                  <Button variant="primary" size="lg" onClick={reveal} className="min-w-56"><Eye className="h-4.5 w-4.5" /> Revelar resposta</Button>
                  <span className="text-[12px] text-muted">Tente lembrar o significado antes · <kbd className="rounded border border-border px-1">Espaço</kbd></span>
                </div>
              ) : (
                <div className={cn('anim-fade grid grid-cols-2 gap-2.5 sm:grid-cols-4', !flipped && 'pointer-events-none opacity-60')}>
                  {([1, 2, 3, 4] as Rating[]).map((r) => (
                    <button key={r} disabled={busy || !flipped} onClick={() => rate(r)} className={cn('group flex flex-col items-center gap-0.5 rounded-2xl border-2 px-2 py-3 text-center transition active:scale-[.97] disabled:opacity-60', RATING_META[r].cls)}>
                      <span className="text-[16px] font-semibold">{RATING_META[r].label}</span>
                      <span className="text-[12px] font-medium opacity-80">{current.previews?.[r] ?? ''}</span>
                      <span className="hidden text-[11px] opacity-70 sm:block">{RATING_META[r].hint}</span>
                      <kbd className="mt-1 hidden rounded border border-current/30 px-1.5 text-[11px] opacity-70 sm:block">{RATING_META[r].key}</kbd>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
        {queue !== null && !done && totalPending > total && <p className="mt-4 text-center text-[12px] text-muted">Sessão limitada a {total} de {totalPending} cards pendentes. Você não precisa revisar tudo de uma vez.</p>}
      </main>
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="rounded-xl bg-subtle px-3.5 py-2.5"><span className="mr-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</span>{children}</div>;
}

function Summary({ total, tally, ms, remaining, onMore }: { total: number; tally: Record<Rating, number>; ms: number; remaining: number | null; onMore: () => void }) {
  const min = Math.max(1, Math.round(ms / 60000));
  const recalled = tally[2] + tally[3] + tally[4];
  return (
    <div className="anim-pop mx-auto w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success"><PartyPopper className="h-7 w-7" /></span>
      {total === 0 ? (
        <><h1 className="mt-4 text-[22px] font-semibold">Nada para revisar agora</h1><p className="mt-1 text-[14px] text-muted">Todos os cards estão em dia. Volte mais tarde ou cadastre novas palavras.</p></>
      ) : (
        <>
          <h1 className="mt-4 text-[22px] font-semibold">Sessão concluída!</h1>
          <p className="mt-1 text-[14px] text-muted">{total} {total === 1 ? 'avaliação' : 'avaliações'} em cerca de {min} min · {Math.round((recalled / total) * 100)}% lembradas</p>
          <div className="mt-5 grid grid-cols-4 gap-2">
            {([1, 2, 3, 4] as Rating[]).map((r) => (
              <div key={r} className={cn('rounded-xl px-1 py-2.5', RATING_META[r].chip)}><div className="text-[20px] font-semibold tabular-nums">{tally[r]}</div><div className="text-[11.5px] font-medium">{RATING_META[r].label}</div></div>
            ))}
          </div>
        </>
      )}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        {!!remaining && <Button variant="outline" onClick={onMore}><RotateCw className="h-4 w-4" /> Revisar mais ({remaining})</Button>}
        <Link href="/vocabulario"><Button variant="primary" className="w-full">Concluir</Button></Link>
      </div>
    </div>
  );
}
