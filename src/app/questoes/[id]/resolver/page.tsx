'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, Check, CircleCheck, ClipboardList, Eye, EyeOff, FileText, Flag, NotebookPen, Pause, Play, Plus, Sigma, Timer } from 'lucide-react';
import { api, ApiErr, refreshAll, useApi } from '@/lib/api';
import { ERROR_REASONS, OUTCOMES, label } from '@/lib/constants';
import { formatDuration } from '@/lib/dates';
import { useSettings } from '@/lib/settings';
import type { Attempt, QuestionDetail } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, Dialog, ErrorState, Field, Select, Skeleton, Spinner, Textarea } from '@/components/ui';
import { RichEditor, RichView } from '@/components/editor';
import { MathText } from '@/components/math';
import { FormulaCard } from '@/components/formula-card';
import { Notebook, type NbStatus } from '@/components/notebook';

export default function SolvePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <React.Suspense fallback={<Skeleton className="h-[600px]" />}>
      <SolveInner id={React.use(params).id} />
    </React.Suspense>
  );
}

type SimCtx = { simuladoId: string; title: string; position: number; total: number; prevId: string | null; nextId: string | null };
type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

function SolveInner({ id }: { id: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const attemptId = sp.get('tentativa');
  const { settings } = useSettings();
  const { data: q, error, mutate: mutateQ } = useApi<QuestionDetail>(`/api/questions/${id}`);

  // Sem ?tentativa=: retoma a tentativa em andamento ou cria uma nova.
  React.useEffect(() => {
    if (!q || attemptId) return;
    const open = q.attempts.find((a) => a.status === 'IN_PROGRESS');
    if (open) { router.replace(`/questoes/${id}/resolver?tentativa=${open.id}`); return; }
    let cancelled = false;
    api<Attempt>(`/api/questions/${id}/attempts`, { method: 'POST' }).then((a) => { if (!cancelled) { void refreshAll(); router.replace(`/questoes/${id}/resolver?tentativa=${a.id}`); } }).catch((e) => toast.error(e.message));
    return () => { cancelled = true; };
  }, [q, attemptId, id, router]);

  if (error) return <ErrorState message={error.message} />;
  if (!q || !attemptId) return <Skeleton className="h-[600px]" />;
  const found = q.attempts.find((a) => a.id === attemptId);
  if (!found) return <ErrorState message="Tentativa não encontrada para esta questão." />;
  return <Workspace key={attemptId} q={q} attemptId={attemptId} autosaveMs={Math.max(1, Number(settings.autosaveSeconds) || 2) * 1000} autoStart={settings.timerAutoStart === '1'} slowMin={Number(settings.timerSlowMinutes) || 5} reloadQuestion={() => mutateQ()} />;
}

function Workspace({ q, attemptId, autosaveMs, autoStart, slowMin, reloadQuestion }: { q: QuestionDetail; attemptId: string; autosaveMs: number; autoStart: boolean; slowMin: number; reloadQuestion: () => void }) {
  const router = useRouter();
  const { data: attempt, mutate } = useApi<Attempt>(`/api/attempts/${attemptId}`, { revalidateOnFocus: false });
  const [solution, setSolution] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null | undefined>(undefined);
  const [notes, setNotes] = React.useState<string | null>(null);
  const [save, setSave] = React.useState<SaveState>('saved');
  const [savedAt, setSavedAt] = React.useState<Date | null>(null);
  const [finishOpen, setFinishOpen] = React.useState(false);
  const [showFormulas, setShowFormulas] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  // Gabarito e justificativa começam SEMPRE ocultos; só aparecem por ação consciente (não altera tentativas nem estatísticas).
  const [showAnswer, setShowAnswer] = React.useState(false);
  const [mode, setMode] = React.useState<'NOTEBOOK' | 'TEXT' | null>(null);
  const [wide, setWide] = React.useState(false);
  const [nbStatus, setNbStatus] = React.useState<NbStatus>('saved');
  const flushNb = React.useRef<(() => Promise<void>) | null>(null);
  const offset = React.useRef(0);
  const [, tick] = React.useState(0);

  const finished = attempt?.status === 'FINISHED';
  const { data: sim } = useApi<SimCtx | null>(`/api/questions/${q.id}/simulado`, { revalidateOnFocus: false });

  // Inicializa campos locais uma única vez, quando a tentativa chega.
  React.useEffect(() => {
    if (!attempt) return;
    if (attempt.serverNow) offset.current = attempt.serverNow - Date.now();
    setSolution((s) => s ?? attempt.solutionHtml);
    setSelected((s) => (s === undefined ? attempt.selectedOption : s));
    setNotes((s) => s ?? attempt.difficultyNotes);
    setMode((m) => m ?? attempt.solveMode ?? 'NOTEBOOK');
  }, [attempt]);

  // Auto-iniciar cronômetro (preferência), apenas em tentativas novas.
  const autoStarted = React.useRef(false);
  React.useEffect(() => {
    if (!attempt || autoStarted.current) return;
    autoStarted.current = true;
    if (autoStart && attempt.status === 'IN_PROGRESS' && !attempt.runningSince && attempt.elapsedMs === 0) void timer('start');
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const elapsed = attempt ? attempt.elapsedMs + (attempt.runningSince ? Math.max(0, Date.now() + offset.current - new Date(attempt.runningSince).getTime()) : 0) : 0;
  const running = !!attempt?.runningSince;

  React.useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [running]);

  // Batimento: enquanto a aba está aberta o servidor sabe que o cronômetro deve continuar.
  React.useEffect(() => {
    if (!running || finished) return;
    const beat = () => { api(`/api/attempts/${attemptId}/timer`, { body: { action: 'beat' } }).catch(() => {}); };
    const t = setInterval(beat, 20000);
    return () => clearInterval(t);
  }, [running, finished, attemptId]);

  const timer = async (action: 'start' | 'pause') => {
    try {
      const a = await api<Attempt>(`/api/attempts/${attemptId}/timer`, { body: { action } });
      await mutate(a, { revalidate: false });
      if (a.serverNow) offset.current = a.serverNow - Date.now();
    } catch (e) { toast.error((e as Error).message); }
  };

  // ---- Salvamento automático ----
  const pending = React.useRef<{ solutionHtml?: string; selectedOption?: string | null; difficultyNotes?: string; solveMode?: 'NOTEBOOK' | 'TEXT' }>({});
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = React.useCallback(async (keepalive = false) => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const body = pending.current;
    if (!Object.keys(body).length) return;
    pending.current = {};
    setSave('saving');
    try {
      if (keepalive) {
        await fetch(`/api/attempts/${attemptId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
      } else {
        await api(`/api/attempts/${attemptId}`, { method: 'PATCH', body });
      }
      setSave(Object.keys(pending.current).length ? 'dirty' : 'saved');
      setSavedAt(new Date());
    } catch (e) {
      pending.current = { ...body, ...pending.current };
      setSave('error');
      if (e instanceof ApiErr && e.status === 404) toast.error('Esta tentativa não existe mais.');
    }
  }, [attemptId]);

  const queue = (patch: typeof pending.current) => {
    pending.current = { ...pending.current, ...patch };
    setSave('dirty');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush(), autosaveMs);
  };

  React.useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(true); };
    const onUnload = () => void flush(true);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onUnload); window.removeEventListener('beforeunload', onUnload); void flush(true); };
  }, [flush]);

  const flushAll = async () => { await Promise.all([flush(), flushNb.current?.()]); };
  const switchMode = (m: 'NOTEBOOK' | 'TEXT') => { if (m === mode) return; setMode(m); queue({ solveMode: m }); };

  const newAttempt = async () => {
    await flushAll();
    setBusy(true);
    try {
      const a = await api<Attempt>(`/api/questions/${q.id}/attempts`, { method: 'POST' });
      await refreshAll();
      router.push(`/questoes/${q.id}/resolver?tentativa=${a.id}`);
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  };

  if (!attempt || solution === null || notes === null || mode === null) return <Skeleton className="h-[600px]" />;

  const attemptsSorted = [...q.attempts].sort((a, b) => b.number - a.number);
  const overall: SaveState = save === 'error' || nbStatus === 'error' ? 'error' : save === 'saving' || nbStatus === 'saving' ? 'saving' : save === 'dirty' || nbStatus === 'dirty' ? 'dirty' : 'saved';
  const retrySave = () => { void flush(); void flushNb.current?.(); };
  const saveLabel = overall === 'saving' ? <><Spinner className="h-3.5 w-3.5" /> Salvando…</> : overall === 'dirty' ? 'Alterações não salvas…' : overall === 'error' ? <button className="font-medium text-danger underline" onClick={retrySave}>Falha ao salvar — tentar de novo</button> : <><CircleCheck className="h-3.5 w-3.5 text-success" /> {savedAt ? `Salvo às ${savedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Tudo salvo'}</>;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href={`/questoes/${q.id}`} className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg" onClick={() => void flushAll()}><ArrowLeft className="h-3.5 w-3.5" /> {q.title}</Link>
        {sim && <Link href={`/simulados/${sim.simuladoId}`} onClick={() => void flushAll()} className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-1 text-[12.5px] font-medium text-primary"><ClipboardList className="h-3.5 w-3.5" /> {sim.title} · {sim.position}/{sim.total}</Link>}
        <div className="ml-auto flex items-center gap-2">
          {sim && <Link href={sim.prevId ? `/questoes/${sim.prevId}/resolver` : '#'} aria-disabled={!sim.prevId} onClick={(e) => { if (!sim.prevId) e.preventDefault(); else void flushAll(); }} className={cn(!sim.prevId && 'pointer-events-none opacity-40')}><Button size="sm" variant="outline" tabIndex={-1}><ArrowLeft className="h-4 w-4" /> Anterior</Button></Link>}
          {sim && (sim.nextId
            ? <Link href={`/questoes/${sim.nextId}/resolver`} onClick={() => void flushAll()}><Button size="sm" variant={finished ? 'primary' : 'outline'} tabIndex={-1}>Próxima <ArrowRight className="h-4 w-4" /></Button></Link>
            : <Link href={`/simulados/${sim.simuladoId}`}><Button size="sm" variant={finished ? 'primary' : 'outline'} tabIndex={-1}>Ver resultado</Button></Link>)}
          <Select value={attemptId} onChange={(e) => router.push(`/questoes/${q.id}/resolver?tentativa=${e.target.value}`)} className="h-8 w-auto text-[13px]" aria-label="Tentativa">
            {attemptsSorted.map((a) => <option key={a.id} value={a.id}>Tentativa #{a.number} {a.status === 'FINISHED' ? `— ${a.outcome ? label(OUTCOMES, a.outcome) : 'estudo'}` : '(em andamento)'}</option>)}
          </Select>
          <Button size="sm" variant="outline" onClick={newAttempt} loading={busy}><Plus className="h-4 w-4" /> Nova tentativa</Button>
        </div>
      </div>

      {/* Barra do cronômetro */}
      <Card className={cn('sticky top-14 z-10 mb-4 flex flex-wrap items-center gap-3 px-4 py-3 shadow-sm', running && 'border-primary/50')}>
        <Timer className={cn('h-5 w-5', running ? 'text-primary' : 'text-muted')} />
        <div className="font-mono text-[28px] leading-none font-semibold tabular-nums" aria-live="off" aria-label={`Tempo: ${formatDuration(elapsed)}`}>{formatDuration(elapsed)}</div>
        {finished ? <><Badge tone={attempt.isCorrect === true ? 'success' : attempt.isCorrect === false ? 'danger' : 'neutral'}>Finalizada · {attempt.outcome ? label(OUTCOMES, attempt.outcome) : 'estudo'}</Badge>{sim && (sim.nextId ? <Link href={`/questoes/${sim.nextId}/resolver`}><Button variant="primary">Próxima questão ({sim.position + 1}/{sim.total}) <ArrowRight className="h-4 w-4" /></Button></Link> : <Link href={`/simulados/${sim.simuladoId}`}><Button variant="primary">Ver resultado do simulado</Button></Link>)}</> : (
          <div className="flex items-center gap-2">
            {running ? <Button onClick={() => timer('pause')}><Pause className="h-4 w-4" /> Pausar</Button>
              : <Button variant="primary" onClick={() => timer('start')}><Play className="h-4 w-4" /> {attempt.elapsedMs > 0 ? 'Continuar' : 'Iniciar cronômetro'}</Button>}
            <Button variant="outline" onClick={() => { void flushAll(); setFinishOpen(true); }}><Flag className="h-4 w-4" /> Finalizar tentativa</Button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5 text-[12.5px] text-muted">{saveLabel}</div>
      </Card>

      <div className={cn('grid gap-4', wide ? 'xl:grid-cols-[minmax(0,3fr)_minmax(0,9fr)]' : 'xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]')}>
        <div className="space-y-3 xl:sticky xl:top-[172px] xl:max-h-[calc(100vh-190px)] xl:self-start xl:overflow-y-auto">
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-muted uppercase">Enunciado</h2>
              {(q.correctOption || q.justification) && (
                <Button size="sm" variant={showAnswer ? 'secondary' : 'outline'} onClick={() => setShowAnswer((v) => !v)} aria-pressed={showAnswer} title={showAnswer ? 'O gabarito está visível' : 'O gabarito está oculto'}>
                  {showAnswer ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {showAnswer ? 'Ocultar gabarito' : 'Mostrar gabarito'}
                </Button>
              )}
            </div>
            <RichView html={q.statementHtml} />
            {q.kind === 'OBJECTIVE' && (
              <div className="mt-3 space-y-1.5" role="radiogroup" aria-label="Sua resposta">
                {q.options.map((o) => {
                  const isSel = selected === o.label;
                  const reveal = showAnswer;
                  const isRight = reveal && o.label === q.correctOption;
                  const isWrong = reveal && isSel && o.label !== q.correctOption;
                  return (
                    <button key={o.id} role="radio" aria-checked={isSel} type="button" onClick={() => { const v = isSel ? null : o.label; setSelected(v); queue({ selectedOption: v }); }} className={cn('flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left transition', isRight ? 'border-success bg-success-soft' : isWrong ? 'border-danger bg-danger-soft' : isSel ? 'border-primary bg-primary-soft' : 'border-border hover:border-primary/50')}>
                      <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[12px] font-semibold', isSel ? 'bg-primary text-primary-fg' : 'bg-subtle')}>{o.label}</span>
                      <span className="pt-px text-[14px]"><MathText text={o.text} /></span>
                      {isRight && <Check className="ml-auto h-4 w-4 shrink-0 text-success" />}
                    </button>
                  );
                })}
              </div>
            )}
            {showAnswer && q.justification && <div className="mt-3 border-t border-border pt-3"><h3 className="mb-1 text-[12px] font-semibold text-muted uppercase">Justificativa do gabarito</h3><RichView html={q.justification} /></div>}
          </Card>
          <Button variant="outline" size="sm" onClick={() => setShowFormulas((s) => !s)} className="w-full justify-center"><Sigma className="h-4 w-4" /> {showFormulas ? 'Ocultar' : 'Consultar'} fórmulas e macetes ({q.formulas.length})</Button>
          {showFormulas && <div className="space-y-2">{q.formulas.map((f) => <FormulaCard key={f.id} formula={f} compact />)}{q.formulas.length === 0 && <p className="text-[13px] text-muted">Nenhuma fórmula vinculada a esta questão.</p>}</div>}
        </div>

        <div className="min-w-0 space-y-3">
          <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1" role="tablist" aria-label="Modo de resolução">
            {([['NOTEBOOK', 'Caderno', NotebookPen], ['TEXT', 'Editor de texto', FileText]] as const).map(([m, lbl, Icon]) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)} className={cn('flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-[13.5px] font-medium transition', mode === m ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-subtle hover:text-fg')}>
                <Icon className="h-4 w-4" /> {lbl}
              </button>
            ))}
          </div>
          <Notebook attemptId={attemptId} autosaveMs={autosaveMs} visible={mode === 'NOTEBOOK'} flushRef={flushNb} onStatus={setNbStatus} wide={wide} onToggleWide={() => setWide((w) => !w)} />
          <div className={mode === 'TEXT' ? '' : 'hidden'}>
            <RichEditor value={solution} onChange={(v) => { setSolution(v); queue({ solutionHtml: v }); }} minHeight={420} refs={{ questionId: q.id, attemptId }} placeholder="Registre aqui o seu raciocínio: use “Etapa” para dividir a resolução, “Fórmula” para LaTeX, imagens e desenhos. Tudo é salvo automaticamente." />
          </div>
          <Card className="p-4">
            <Field label="Dificuldades encontradas nesta tentativa">
              <Textarea value={notes} rows={2} onChange={(e) => { setNotes(e.target.value); queue({ difficultyNotes: e.target.value }); }} placeholder="Onde travou? O que faltou lembrar?" />
            </Field>
          </Card>
        </div>
      </div>

      <FinishDialog open={finishOpen} onClose={() => setFinishOpen(false)} q={q} attempt={attempt} selected={selected ?? null} elapsed={elapsed} slowMin={slowMin} notes={notes}
        onDone={async () => { setFinishOpen(false); pending.current = {}; await mutate(); await reloadQuestion(); await refreshAll(); toast.success('Tentativa finalizada.'); }} />
    </>
  );
}

function FinishDialog({ open, onClose, q, attempt, selected, elapsed, slowMin, notes, onDone }: { open: boolean; onClose: () => void; q: QuestionDetail; attempt: Attempt; selected: string | null; elapsed: number; slowMin: number; notes: string; onDone: () => void | Promise<void> }) {
  const [outcome, setOutcome] = React.useState<string>('');
  const [answer, setAnswer] = React.useState<string>('');
  const [reason, setReason] = React.useState('');
  const [note, setNote] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) { setOutcome(''); setAnswer(selected ?? ''); setReason(attempt.errorReason ?? ''); setNote(attempt.errorNote ?? ''); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const isError = outcome === 'WRONG' || outcome === 'UNSOLVED';
  const slow = elapsed > slowMin * 60000;

  const submit = async (studyOnly = false) => {
    setSaving(true);
    try {
      await api(`/api/attempts/${attempt.id}/finish`, { body: { outcome: studyOnly ? null : outcome || null, selectedOption: answer || null, errorReason: isError && !studyOnly ? reason || null : null, errorNote: note, difficultyNotes: notes } });
      await onDone();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="Finalizar tentativa" description={`Tempo registrado: ${formatDuration(elapsed)}. O resultado alimenta suas estatísticas.`}
      footer={<><Button className="mr-auto" variant="ghost" onClick={() => submit(true)} disabled={saving}>Finalizar sem avaliar (só estudo)</Button><Button onClick={onClose}>Voltar</Button><Button variant="primary" loading={saving} onClick={() => submit(false)}>Finalizar</Button></>}>
      <div className="space-y-4">
        {q.kind === 'OBJECTIVE' && (
          <Field label="Resposta marcada" hint={q.correctOption ? undefined : 'Esta questão ainda não tem gabarito cadastrado.'}>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setAnswer('')} className={cn('h-9 rounded-lg border px-3 text-[13px]', !answer ? 'border-primary bg-primary-soft' : 'border-border')}>Nenhuma</button>
              {q.options.map((o) => <button key={o.id} type="button" onClick={() => setAnswer(o.label)} className={cn('h-9 w-9 rounded-lg border text-[13px] font-semibold', answer === o.label ? 'border-primary bg-primary text-primary-fg' : 'border-border hover:border-primary')}>{o.label}</button>)}
            </div>
          </Field>
        )}
        <Field label="Como foi esta tentativa?" hint={slow && outcome === 'CORRECT' ? `Você levou mais de ${slowMin} min — considere “Resolvi, mas demorei demais”.` : undefined}>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {OUTCOMES.map((o) => (
              <button key={o.value} type="button" onClick={() => setOutcome(outcome === o.value ? '' : o.value)} aria-pressed={outcome === o.value} className={cn('rounded-lg border px-3 py-2 text-left text-[13.5px] transition', outcome === o.value ? 'border-primary bg-primary-soft font-medium' : 'border-border hover:border-primary/50')}>{o.label}</button>
            ))}
          </div>
        </Field>
        {isError && (
          <div className="anim-fade space-y-3 rounded-lg bg-danger-soft/50 p-3">
            <Field label="Motivo do erro">
              <Select value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Selecione…</option>{ERROR_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select>
            </Field>
            <Field label="Observação sobre o erro"><Textarea value={note} rows={2} onChange={(e) => setNote(e.target.value)} placeholder="O que aconteceu? O que fazer diferente da próxima vez?" /></Field>
          </div>
        )}
        {!outcome && (answer && q.correctOption
          ? <p className="text-[12.5px] text-muted">Sem escolher um resultado, a tentativa é corrigida automaticamente pelo gabarito, sem exibi-lo agora.</p>
          : <p className="text-[12.5px] text-muted">Sem resultado, a tentativa conta apenas como tempo de estudo (não entra na taxa de acerto).</p>)}
      </div>
    </Dialog>
  );
}
