'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { CalendarPlus, CalendarRange, ChevronLeft, ChevronRight, History, MoreHorizontal, Pencil, Plus, Trash2, FileText, FileDown } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { formatBRShort, todayLocal } from '@/lib/dates';
import { DAY_STATUS_LABEL, dayStatus, datesBetween, formatHours, pendingBySubject, pickDefaultWeek, isActiveSession, durationMin } from '@/lib/schedule';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, ErrorState, MenuItem, PageHeader, Popover, Skeleton, Textarea, useConfirm } from '@/components/ui';
import { SessionCard, StatusChip, dayName, weekRange, weekTitle, type SSession, type SWeek, type SWeekLite } from '@/components/schedule-bits';
import { MoveDialog, SessionDialog, WeekDialog } from '@/components/schedule-forms';

export default function SchedulePage() {
  return <React.Suspense fallback={<Skeleton className="h-96" />}><Inner /></React.Suspense>;
}

function Tile({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: 'success' | 'warn' }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
      <div className="text-[12px] font-medium text-muted">{label}</div>
      <div className={cn('mt-0.5 text-[22px] leading-tight font-semibold tabular-nums', tone === 'success' && 'text-success', tone === 'warn' && 'text-warn')}>{value}</div>
      {hint && <div className="text-[11.5px] text-muted">{hint}</div>}
    </div>
  );
}

function Inner() {
  const router = useRouter();
  const sp = useSearchParams();
  const confirm = useConfirm();
  const today = todayLocal();
  const { data: weeks, error, isLoading } = useApi<SWeekLite[]>('/api/schedule/weeks');
  const def = weeks ? pickDefaultWeek(weeks, today) : null;
  const sel = weeks?.find((w) => w.id === sp.get('semana')) ?? def;
  const { data: week } = useApi<SWeek>(sel ? `/api/schedule/weeks/${sel.id}` : null);

  const [daySel, setDaySel] = React.useState('');
  const [sessionDlg, setSessionDlg] = React.useState<{ open: boolean; session: SSession | null; date?: string }>({ open: false, session: null });
  const [moveDlg, setMoveDlg] = React.useState<{ session: SSession | null; mode: 'move' | 'duplicate' }>({ session: null, mode: 'move' });
  const [weekDlg, setWeekDlg] = React.useState(false);

  const days = React.useMemo(() => (week ? datesBetween(week.startDate, week.endDate) : []), [week]);
  React.useEffect(() => {
    if (days.length && !days.includes(daySel)) setDaySel(days.includes(today) ? today : days[0]);
  }, [days, daySel, today]);

  if (error) return <ErrorState message={error.message} />;
  if (isLoading && !weeks) return <Skeleton className="h-96" />;
  if (!weeks?.length || !sel) {
    return (
      <>
        <PageHeader title="Cronograma Semanal" subtitle="Planeje a semana de estudos para o ENEM e acompanhe o andamento." />
        <EmptyState icon={CalendarRange} title="Nenhuma semana cadastrada" description="Cadastre a primeira semana manualmente ou cole a grade completa em texto para importar."
          action={<Link href="/cronograma/nova"><Button variant="primary"><CalendarPlus className="h-4 w-4" /> Cadastrar semana</Button></Link>} />
      </>
    );
  }

  const idx = weeks.findIndex((w) => w.id === sel.id);
  const go = (id: string | undefined) => id && router.push(`/cronograma?semana=${id}`);
  const isDefault = def?.id === sel.id;
  const stats = week?.stats ?? sel.stats;
  const byDay = new Map<string, SSession[]>();
  for (const s of week?.sessions ?? []) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  const pendingSessions = (week?.sessions ?? []).filter((s) => isActiveSession(s) && s.status !== 'DONE' && s.status !== 'SKIPPED');

  const removeWeek = async () => {
    if (!week || !(await confirm({ title: 'Excluir semana?', description: `${weekTitle(week)} e todas as suas ${week.sessions.length} sessões (com o progresso) serão removidas. Esta ação não pode ser desfeita.`, confirmLabel: 'Excluir semana', danger: true }))) return;
    try { await api(`/api/schedule/weeks/${week.id}`, { method: 'DELETE' }); toast.success('Semana excluída.'); await refreshAll(); router.push('/cronograma'); } catch (e) { toast.error((e as Error).message); }
  };

  const openNew = (date?: string) => setSessionDlg({ open: true, session: null, date });
  const cardProps = { today, onEdit: (s: SSession) => setSessionDlg({ open: true, session: s }), onMove: (s: SSession, mode: 'move' | 'duplicate') => setMoveDlg({ session: s, mode }) };

  return (
    <>
      <PageHeader
        title="Cronograma Semanal"
        subtitle={<><b className="text-fg">{weekTitle(sel)}</b> · {weekRange(sel)}{sel.state === 'CURRENT' ? <Badge tone="primary" className="ml-2">semana atual</Badge> : sel.state === 'FUTURE' ? <Badge className="ml-2">futura</Badge> : <Badge className="ml-2">encerrada</Badge>}</>}
        actions={
          <>
            <div className="flex items-center rounded-lg border border-border bg-card">
              <button type="button" aria-label="Semana anterior" disabled={idx <= 0} onClick={() => go(weeks[idx - 1]?.id)} className="flex h-9 w-9 items-center justify-center rounded-l-lg hover:bg-subtle disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" disabled={isDefault} onClick={() => router.push('/cronograma')} className="h-9 border-x border-border px-3 text-[13px] font-medium hover:bg-subtle disabled:text-muted">Hoje</button>
              <button type="button" aria-label="Próxima semana" disabled={idx >= weeks.length - 1} onClick={() => go(weeks[idx + 1]?.id)} className="flex h-9 w-9 items-center justify-center rounded-r-lg hover:bg-subtle disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <Link href={`/cronograma/imprimir?semana=${sel.id}`} target="_blank"><Button variant="outline" aria-label="Gerar PDF da semana"><FileDown className="h-4 w-4" /> <span className="hidden sm:inline">PDF</span></Button></Link>
            <Link href="/cronograma/historico"><Button variant="outline"><History className="h-4 w-4" /> <span className="hidden sm:inline">Histórico</span></Button></Link>
            <Link href="/cronograma/nova"><Button variant="outline"><CalendarPlus className="h-4 w-4" /> <span className="hidden sm:inline">Nova semana</span></Button></Link>
            <Button variant="primary" onClick={() => openNew(daySel)} disabled={!week}><Plus className="h-4 w-4" /> Sessão</Button>
            <Popover align="right" trigger={({ toggle }) => <Button variant="ghost" onClick={toggle} aria-label="Mais opções da semana"><MoreHorizontal className="h-4 w-4" /></Button>}>
              {(close) => (<><MenuItem icon={Pencil} onClick={() => { close(); setWeekDlg(true); }}>Editar semana</MenuItem><MenuItem icon={Trash2} danger onClick={() => { close(); void removeWeek(); }}>Excluir semana</MenuItem></>)}
            </Popover>
          </>
        }
      />

      {/* Progresso e resumo */}
      <div className="mb-4 space-y-3">
        <div className="flex items-center gap-3" aria-label="Progresso da semana">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${stats.progressPct}%` }} /></div>
          <span className="w-12 text-right text-[14px] font-semibold tabular-nums">{stats.progressPct}%</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Tile label="Horas planejadas" value={formatHours(stats.plannedMin)} />
          <Tile label="Horas concluídas" value={formatHours(stats.doneMin)} tone="success" />
          <Tile label="Sessões" value={stats.sessions} hint={stats.skippedSessions ? `${stats.skippedSessions} não realizada(s)` : undefined} />
          <Tile label="Sessões concluídas" value={`${stats.doneSessions}/${stats.sessions}`} tone="success" />
          <Tile label="Atividades pendentes" value={stats.pendingActivities} tone={stats.pendingActivities ? 'warn' : undefined} />
        </div>
      </div>

      {!week ? <Skeleton className="h-80" /> : (
        <>
          {/* Navegação de dias no celular */}
          <div className="sticky top-14 z-10 -mx-4 mb-3 flex gap-1 overflow-x-auto border-b border-border bg-bg/95 px-4 py-2 backdrop-blur lg:hidden" role="tablist" aria-label="Dias da semana">
            {days.map((d) => {
              const st = dayStatus(byDay.get(d) ?? []);
              return (
                <button key={d} role="tab" aria-selected={daySel === d} onClick={() => setDaySel(d)} className={cn('flex min-w-[52px] flex-col items-center rounded-lg border px-2 py-1 text-[12px]', daySel === d ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-card text-muted')}>
                  <span className="font-semibold uppercase">{dayName(d).slice(0, 3)}</span>
                  <span className="tabular-nums">{formatBRShort(d).slice(0, 2)}</span>
                  <span className={cn('mt-0.5 h-1 w-4 rounded-full', st === 'DONE' ? 'bg-success' : st === 'IN_PROGRESS' || st === 'PARTIAL' ? 'bg-warn' : st === 'PENDING' ? 'bg-border' : 'bg-transparent')} />
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            {days.map((d) => {
              const list = byDay.get(d) ?? [];
              const active = list.filter(isActiveSession);
              const minutes = active.reduce((n, s) => n + durationMin(s.startTime, s.endTime), 0);
              const st = dayStatus(list);
              return (
                <section key={d} className={cn('gap-3 lg:grid lg:grid-cols-[150px_minmax(0,1fr)]', d !== daySel && 'hidden lg:grid')} aria-label={`${dayName(d)} ${formatBRShort(d)}`}>
                  <div className={cn('flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 lg:block', d === today ? 'border-primary/50 bg-primary-soft/50' : 'border-border bg-card')}>
                    <Link href={`/cronograma/dia/${d}`} className="group block" title="Abrir a visão detalhada do dia">
                      <div className="text-[14px] font-semibold group-hover:text-primary">{dayName(d)}{d === today && <span className="ml-1.5 text-[11px] font-semibold text-primary uppercase">hoje</span>}</div>
                      <div className="text-[13px] text-muted tabular-nums">{formatBRShort(d)}</div>
                    </Link>
                    <div className="flex items-center gap-2 lg:mt-1.5 lg:flex-col lg:items-start lg:gap-1">
                      <span className="text-[12.5px] text-muted tabular-nums">{minutes ? formatHours(minutes) : '—'}</span>
                      <Badge tone={st === 'DONE' ? 'success' : st === 'IN_PROGRESS' || st === 'PARTIAL' ? 'warn' : 'neutral'}>{DAY_STATUS_LABEL[st]}</Badge>
                    </div>
                  </div>
                  <div className="mt-2 grid content-start gap-2 md:grid-cols-2 lg:mt-0">
                    {list.length === 0 && (
                      <div className="flex items-center justify-between rounded-xl border border-dashed border-border px-3 py-3 text-[13px] text-muted md:col-span-2">
                        Nenhuma sessão programada.
                        <button type="button" onClick={() => openNew(d)} className="font-medium text-primary hover:underline">+ Adicionar</button>
                      </div>
                    )}
                    {list.map((s) => <SessionCard key={s.id} session={s} {...cardProps} />)}
                    {list.length > 0 && <button type="button" onClick={() => openNew(d)} className="rounded-lg border border-dashed border-border py-1.5 text-[12.5px] text-muted hover:border-primary hover:text-primary md:col-span-2">+ Adicionar sessão em {dayName(d).toLowerCase()}</button>}
                  </div>
                </section>
              );
            })}
          </div>

          {sel.state === 'PAST' && pendingSessions.length > 0 && (
            <Card className="mt-5 border-warn/40 p-4">
              <h2 className="text-[14.5px] font-semibold">Pendências desta semana ({pendingSessions.length} sessões)</h2>
              <p className="mt-0.5 mb-3 text-[13px] text-muted">Nada é movido ou apagado sozinho. Mantenha na semana original, reprograme as pendências ou duplique a sessão — o histórico original é sempre preservado.</p>
              <ul className="divide-y divide-border">
                {pendingSessions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-[13.5px]">
                    <span className="w-24 text-muted tabular-nums">{dayName(s.date).slice(0, 3)} {formatBRShort(s.date)}</span>
                    <span className="font-semibold">{s.subjectLabel}</span>
                    <span className="text-muted tabular-nums">{s.startTime}–{s.endTime} · {s.items.filter((i) => i.status !== 'DONE').length || '—'} pendente(s)</span>
                    <span className="ml-auto flex items-center gap-1.5">
                      <StatusChip status={s.status} onChange={(st) => api(`/api/schedule/sessions/${s.id}/status`, { method: 'PATCH', body: { status: st } }).then(refreshAll).catch((e) => toast.error((e as Error).message))} />
                      <Button size="sm" variant="outline" onClick={() => setMoveDlg({ session: s, mode: 'move' })}>Reprogramar</Button>
                      <Button size="sm" variant="outline" onClick={() => setMoveDlg({ session: s, mode: 'duplicate' })}>Duplicar</Button>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <WeekFooter week={week} />
        </>
      )}

      {week && <SessionDialog open={sessionDlg.open} onClose={() => setSessionDlg((x) => ({ ...x, open: false }))} week={week} session={sessionDlg.session} defaultDate={sessionDlg.date} />}
      <MoveDialog open={!!moveDlg.session} onClose={() => setMoveDlg((x) => ({ ...x, session: null }))} session={moveDlg.session} mode={moveDlg.mode} weeks={weeks} />
      {week && <WeekDialog open={weekDlg} onClose={() => setWeekDlg(false)} week={week} />}
    </>
  );
}

function WeekFooter({ week }: { week: SWeek }) {
  const [notes, setNotes] = React.useState(week.notes);
  const [reflection, setReflection] = React.useState(week.reflection);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { setNotes(week.notes); setReflection(week.reflection); }, [week.id, week.notes, week.reflection]);
  const dirty = notes !== week.notes || reflection !== week.reflection;
  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/schedule/weeks/${week.id}`, { method: 'PUT', body: { name: week.name, number: week.number, total: week.total, startDate: week.startDate, endDate: week.endDate, notes, reflection } });
      toast.success('Observações salvas.');
      await refreshAll();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const days = datesBetween(week.startDate, week.endDate).length;
  const pend = pendingBySubject(week.sessions).slice(0, 4);
  const s = week.stats;
  return (
    <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="space-y-3 p-4">
        <h2 className="flex items-center gap-1.5 text-[14.5px] font-semibold"><FileText className="h-4 w-4 text-muted" /> Observações da semana</h2>
        <div>
          <label className="mb-1 block text-[12px] font-medium text-muted" htmlFor="wk-notes">Observações gerais</label>
          <Textarea id="wk-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-[12px] font-medium text-muted" htmlFor="wk-refl">Dificuldades, reforços, metas e ajustes para a próxima semana</label>
          <Textarea id="wk-refl" rows={3} value={reflection} onChange={(e) => setReflection(e.target.value)} />
        </div>
        <div className="flex justify-end"><Button variant="primary" size="sm" loading={busy} disabled={!dirty} onClick={save}>Salvar observações</Button></div>
      </Card>
      <Card className="p-4">
        <h2 className="mb-2 text-[14.5px] font-semibold">Consistência</h2>
        <dl className="space-y-1.5 text-[13.5px]">
          <div className="flex justify-between"><dt className="text-muted">Dias em que estudei</dt><dd className="font-medium tabular-nums">{s.studyDays}/{days}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Sessões concluídas</dt><dd className="font-medium tabular-nums">{s.doneSessions}/{s.sessions}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Horas planejadas × realizadas</dt><dd className="font-medium tabular-nums">{formatHours(s.plannedMin)} × {formatHours(s.doneMin)}</dd></div>
        </dl>
        <div className="mt-3 border-t border-border pt-2.5">
          <div className="mb-1 text-[12px] font-medium text-muted">Mais pendências por disciplina</div>
          {pend.length === 0 ? <p className="text-[13px] text-muted">Sem pendências.</p> : (
            <ul className="space-y-1 text-[13px]">{pend.map((p) => <li key={p.label} className="flex justify-between"><span>{p.label}</span><span className="font-medium tabular-nums">{p.count}</span></li>)}</ul>
          )}
        </div>
      </Card>
    </div>
  );
}
