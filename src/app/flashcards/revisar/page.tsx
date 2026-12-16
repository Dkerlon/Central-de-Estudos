'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, Eye, PartyPopper, RotateCw, X } from 'lucide-react';
import { api, refreshAll } from '@/lib/api';
import { useSettings } from '@/lib/settings';
import { formatDuration } from '@/lib/dates';
import { RATING_META, type FcSessionSummary, type FcSummary, type Flashcard, type Rating } from '@/lib/flashcards';
import { cn } from '@/lib/utils';
import { Button, Spinner } from '@/components/ui';
import { resetFabClock } from '@/components/vocab-fab';
import { BackExtras, CategoryBadge, FcText } from '@/components/flashcard-bits';

type ReviewResp = { card: Flashcard; nextInMinutes: number; nextInDays: number; nextLabel: string };
type Start = { sessionId: string | null; scopeLabel: string; total: number; cards: Flashcard[] };
/** Cards em passos de minutos que voltam em até 20 min reaparecem na mesma sessão (como no Anki). */
const REQUEUE_WITHIN_MIN = 20;

export default function ReviewPage() {
  return <React.Suspense fallback={<div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div>}><Inner /></React.Suspense>;
}

/** Atalhos de teclado não podem disparar enquanto o usuário digita. */
const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)); };

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { settings, loaded } = useSettings();
  const filters = React.useMemo(() => ({ mode: sp.get('mode') ?? 'all', category: sp.get('cat') || null, subjectId: sp.get('subject') || null, topicId: sp.get('topic') || null, lessonId: sp.get('lesson') || null, deckId: sp.get('deck') || null, limit: Number(sp.get('limit')) || Number(settings.vocabMaxPerSession) || 20 }), [sp, settings.vocabMaxPerSession]);
  const exitHref = filters.lessonId ? `/aulas/${filters.lessonId}` : filters.category === 'VOCAB' && !filters.deckId ? '/flashcards?cat=VOCAB' : '/flashcards';

  const [queue, setQueue] = React.useState<Flashcard[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [totalPending, setTotalPending] = React.useState(0);
  const [label, setLabel] = React.useState('');
  const [sessionId, setSessionId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tally, setTally] = React.useState<Record<Rating, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const [reviews, setReviews] = React.useState(0);
  const [feedback, setFeedback] = React.useState<{ rating: Rating; text: string; k: number } | null>(null);
  const [revealed, setRevealed] = React.useState(false); // verso montado (só então o conteúdo existe no DOM)
  const [flipped, setFlipped] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [summary, setSummary] = React.useState<FcSessionSummary | null>(null);
  const [remaining, setRemaining] = React.useState<number | null>(null);
  const shownAt = React.useRef(0);
  const startedAt = React.useRef(Date.now());
  const started = React.useRef(false);
  const finished = React.useRef(false);

  const load = React.useCallback(async () => {
    try {
      setError(null);
      finished.current = false;
      setSummary(null);
      const s = await api<Start>('/api/flashcards/sessions', { body: filters });
      setQueue(s.cards);
      setTotal(s.cards.length);
      setTotalPending(s.total);
      setLabel(s.scopeLabel);
      setSessionId(s.sessionId);
      startedAt.current = Date.now();
    } catch (e) { setError((e as Error).message); }
  }, [filters]);

  React.useEffect(() => {
    if (!loaded || started.current) return;
    started.current = true;
    resetFabClock();
    void load();
  }, [loaded, load]);

  const current = queue?.[0];
  React.useEffect(() => { shownAt.current = Date.now(); }, [current?.id, current?.reps]);

  const finish = React.useCallback(async () => {
    if (!sessionId || finished.current) return null;
    finished.current = true;
    try {
      const s = await api<FcSessionSummary>(`/api/flashcards/sessions/${sessionId}`, { body: { wallMs: Date.now() - startedAt.current } });
      setSummary(s);
      return s;
    } catch { return null; }
  }, [sessionId]);

  const reveal = React.useCallback(() => {
    if (!current || revealed) return;
    setRevealed(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setFlipped(true)));
  }, [current, revealed]);

  const rate = React.useCallback(async (rating: Rating) => {
    if (!current || !flipped || busy) return;
    setBusy(true);
    try {
      const r = await api<ReviewResp>(`/api/flashcards/${current.id}/review`, { body: { rating, expectedReps: current.reps, sessionId: sessionId ?? undefined, durationMs: Math.min(3_600_000, Date.now() - shownAt.current) } });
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
        void finish();
        api<FcSummary>('/api/flashcards/summary').then((s) => setRemaining(s.pending)).catch(() => setRemaining(null));
      }
    } catch (e) {
      const msg = (e as Error).message;
      toast.error(msg);
      if (/outra aba|já foi avaliado/i.test(msg)) { setFlipped(false); setRevealed(false); started.current = true; await load(); }
    } finally { setBusy(false); }
  }, [current, flipped, busy, queue, load, sessionId, finish]);

  const leave = React.useCallback(async () => { if (reviews > 0) await finish(); router.push(exitHref); }, [reviews, finish, router, exitHref]);

  // Atalhos: Espaço/Enter revela; 1–4 avaliam; Esc sai. Ignorados enquanto se digita em campos de texto.
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.key === 'Escape') { void leave(); return; }
      if (!current) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(); return; }
      if (flipped && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); void rate(Number(e.key) as Rating); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [current, revealed, flipped, reveal, rate, leave]);

  React.useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 1400);
    return () => clearTimeout(t);
  }, [feedback]);

  const uniqueLeft = new Set((queue ?? []).map((c) => c.id)).size;
  const doneCount = total - uniqueLeft;
  const progress = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const done = queue !== null && queue.length === 0;
  const frontLabel = current ? (current.isNew ? 'Novo' : current.state === 'REVIEW' ? 'Revisão' : 'Aprendizagem') : '';

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-bg">
      <header className="mx-auto flex w-full max-w-3xl flex-col gap-1.5 px-4 pt-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button onClick={() => void leave()} aria-label="Sair da revisão (Esc)" title="Sair (Esc)" className="rounded-lg p-2 text-muted hover:bg-subtle hover:text-fg"><X className="h-5 w-5" /></button>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da sessão">
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${done ? 100 : progress}%` }} />
          </div>
          <span className="min-w-14 text-right text-[13px] font-medium text-muted tabular-nums">{queue ? `${Math.min(total, doneCount + (done ? 0 : 1))} / ${total}` : '—'}</span>
        </div>
        {queue && !done && (
          <div className="flex items-center justify-between gap-3 pl-12 text-[12px] text-muted">
            <span className="truncate">{label}{current?.deck ? ` · ${current.deck.name}` : ''}</span>
            <span className="flex shrink-0 items-center gap-2">{current && <CategoryBadge category={current.category} />}<span>{flipped ? 'Verso' : 'Frente'}</span></span>
          </div>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-6 sm:px-6">
        {error ? (
          <div className="text-center"><p className="mb-3 text-danger">{error}</p><Button onClick={() => void load()}>Tentar novamente</Button></div>
        ) : queue === null ? (
          <div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div>
        ) : done ? (
          <Summary total={reviews} tally={tally} summary={summary} ms={Date.now() - startedAt.current} remaining={remaining} exitHref={exitHref} onMore={() => { setTally({ 1: 0, 2: 0, 3: 0, 4: 0 }); setReviews(0); setQueue(null); void load(); }} />
        ) : current && (
          <>
            <div className="relative mb-3 h-8 text-center" aria-live="polite">
              {feedback && <span key={feedback.k} className={cn('anim-fade inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium', RATING_META[feedback.rating].chip)}><CheckCircle2 className="h-3.5 w-3.5" />{feedback.text}</span>}
            </div>
            <div className="flip-scene">
              <div className="flip-card" data-flipped={flipped}>
                <section className="flip-face flex min-h-[300px] flex-col items-center justify-center rounded-3xl border border-border bg-card p-6 text-center shadow-sm sm:min-h-[360px] sm:p-8" aria-hidden={flipped}>
                  <span className="mb-4 text-[11px] font-semibold tracking-[.14em] text-muted uppercase">{frontLabel}{current.subject ? ` · ${current.subject.name}` : ''}</span>
                  {current.category === 'VOCAB'
                    ? <h1 className="text-[34px] leading-tight font-semibold tracking-tight break-words sm:text-[48px]">{current.front}</h1>
                    : <FcText text={current.front} className="text-[22px] leading-snug font-medium sm:text-[28px]" />}
                  {current.category === 'VOCAB' && current.context && <p className="mt-4 max-w-xl text-[15px] text-muted italic">“{current.context}”</p>}
                </section>
                {revealed && (
                  <section className="flip-face flip-back flex min-h-[300px] flex-col justify-center gap-4 rounded-3xl border border-primary/30 bg-card p-6 shadow-sm sm:min-h-[360px] sm:p-8" aria-hidden={!flipped}>
                    <div className="text-center">
                      <div className="text-[13px] font-medium text-muted"><FcText text={current.front} inline /></div>
                      <FcText text={current.back} className="mt-2 text-[20px] leading-snug font-medium sm:text-[22px]" />
                    </div>
                    <BackExtras c={current.category === 'VOCAB' ? { ...current, context: '' } : current} />
                  </section>
                )}
              </div>
            </div>

            <div className="mt-6 min-h-[112px]">
              {!revealed ? (
                <div className="flex flex-col items-center gap-2">
                  <Button variant="primary" size="lg" onClick={reveal} className="min-w-56"><Eye className="h-4.5 w-4.5" /> Revelar resposta</Button>
                  <span className="text-[12px] text-muted">Tente lembrar antes de virar · <kbd className="rounded border border-border px-1">Espaço</kbd></span>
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
        {queue !== null && !done && totalPending > total && <p className="mt-4 text-center text-[12px] text-muted">Sessão limitada a {total} de {totalPending} cartões pendentes. Você não precisa revisar tudo de uma vez.</p>}
      </main>
    </div>
  );
}

function Summary({ total, tally, summary, ms, remaining, exitHref, onMore }: { total: number; tally: Record<Rating, number>; summary: FcSessionSummary | null; ms: number; remaining: number | null; exitHref: string; onMore: () => void }) {
  const t = summary?.tally ?? tally;
  const n = summary?.total ?? total;
  const dur = summary?.durationMs ?? ms;
  const recalled = t[2] + t[3] + t[4];
  return (
    <div className="anim-pop mx-auto w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success"><PartyPopper className="h-7 w-7" /></span>
      {n === 0 ? (
        <><h1 className="mt-4 text-[22px] font-semibold">Nada para revisar agora</h1><p className="mt-1 text-[14px] text-muted">Todos os cartões deste filtro estão em dia. Volte mais tarde ou cadastre novos cartões.</p></>
      ) : (
        <>
          <h1 className="mt-4 text-[22px] font-semibold">Sessão concluída!</h1>
          <p className="mt-1 text-[14px] text-muted">{n} {n === 1 ? 'cartão revisado' : 'cartões revisados'} em {formatDuration(dur)} · {Math.round((recalled / n) * 100)}% lembrados</p>
          <div className="mt-5 grid grid-cols-4 gap-2" aria-label="Distribuição das avaliações">
            {([1, 2, 3, 4] as Rating[]).map((r) => (
              <div key={r} className={cn('rounded-xl px-1 py-2.5', RATING_META[r].chip)}><div className="text-[20px] font-semibold tabular-nums">{t[r]}</div><div className="text-[11.5px] font-medium">{RATING_META[r].label}</div></div>
            ))}
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-subtle">{([1, 2, 3, 4] as Rating[]).map((r) => t[r] > 0 && <div key={r} style={{ width: `${(t[r] / n) * 100}%`, background: RATING_META[r].bar }} />)}</div>
          <p className="mt-3 text-[12.5px] text-muted">{t[1]} esquecido(s) · {t[2]} difícil(is) · {t[4]} fácil(is)</p>
        </>
      )}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        {!!remaining && <Button variant="outline" onClick={onMore}><RotateCw className="h-4 w-4" /> Revisar mais ({remaining})</Button>}
        <Link href={exitHref}><Button variant="primary" className="w-full">Concluir</Button></Link>
      </div>
    </div>
  );
}
