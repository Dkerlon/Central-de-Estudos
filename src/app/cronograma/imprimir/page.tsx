'use client';
import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi } from '@/lib/api';
import { formatBR, formatBRShort, todayLocal } from '@/lib/dates';
import { ACTIVITY_LABEL, STATUS_LABEL, datesBetween, durationMin, formatHours, isActiveSession, isStatus, pickDefaultWeek, subjectColor, type ActivityType } from '@/lib/schedule';
import { Skeleton, ErrorState } from '@/components/ui';
import { dayName, sessionColor, sessionMinutes, weekRange, weekTitle, type SSession, type SWeek, type SWeekLite } from '@/components/schedule-bits';
import { Chip, PdfFooter, PdfHeader, PrintPage, Toggle } from '@/components/print-bits';

export default function PrintSchedulePage() {
  return <React.Suspense fallback={<Skeleton className="m-6 h-96" />}><Inner /></React.Suspense>;
}

function Box({ status, show }: { status: string; show: boolean }) {
  const done = show && status === 'DONE';
  const skipped = show && status === 'SKIPPED';
  return (
    <span aria-hidden style={{ flex: 'none', marginTop: 3, width: 14, height: 14, borderRadius: 4, border: `1.5px solid ${done ? '#059669' : '#98a2b3'}`, background: done ? '#059669' : '#fff', color: '#fff', fontSize: 10, lineHeight: '11px', textAlign: 'center', fontWeight: 800 }}>
      {done ? '✓' : skipped ? <span style={{ color: '#dc2626' }}>–</span> : ''}
    </span>
  );
}

function Inner() {
  const sp = useSearchParams();
  const today = todayLocal();
  const { data: weeks, error } = useApi<SWeekLite[]>('/api/schedule/weeks');
  const id = sp.get('semana') ?? (weeks ? pickDefaultWeek(weeks, today)?.id : undefined);
  const { data: w } = useApi<SWeek>(id ? `/api/schedule/weeks/${id}` : null);
  const [progress, setProgress] = React.useState(true);
  const [notes, setNotes] = React.useState(true);

  if (error) return <ErrorState message={error.message} />;
  if (!w) return <PrintPage backHref="/cronograma" backLabel="Cronograma" ready={false} auto={false} fileTitle="Cronograma semanal"><Skeleton className="h-96" /></PrintPage>;

  const sessions = w.sessions.filter(isActiveSession).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const days = datesBetween(w.startDate, w.endDate);
  const byDay = (d: string) => sessions.filter((s) => s.date === d);
  const totalMin = sessions.reduce((n, s) => n + sessionMinutes(s), 0);
  const bySubject = new Map<string, { min: number; color: string }>();
  for (const s of sessions) { const c = sessionColor(s); const cur = bySubject.get(s.subjectLabel) ?? { min: 0, color: c }; cur.min += sessionMinutes(s); bySubject.set(s.subjectLabel, cur); }
  const subjects = [...bySubject].sort((a, b) => b[1].min - a[1].min);
  const dayMin = (d: string) => byDay(d).reduce((n, s) => n + sessionMinutes(s), 0);
  const title = weekTitle(w);

  return (
    <PrintPage
      backHref={`/cronograma?semana=${w.id}`} backLabel="Cronograma" ready auto={sp.get('auto') === '1'} fileTitle={`Cronograma - ${title}`}
      options={<><Toggle checked={progress} onChange={setProgress}>Mostrar andamento</Toggle><Toggle checked={notes} onChange={setNotes}>Mostrar anotações</Toggle></>}
    >
      <PdfHeader kicker="Cronograma semanal" title={title} meta={<><span>{weekRange(w)}</span><span>· {days.length} dias</span></>}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', background: '#fafafc' }}>
          {[
            ['Horas planejadas', formatHours(totalMin)],
            ['Sessões de estudo', String(sessions.length)],
            ['Disciplinas', String(subjects.length)],
            [progress ? 'Andamento' : 'Dias com estudo', progress ? `${w.stats.progressPct}%` : String(days.filter((d) => byDay(d).length).length)],
          ].map(([k, v], i) => (
            <div key={k} style={{ padding: '10px 16px', borderLeft: i ? '1px solid var(--pdf-line)' : 0 }}>
              <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--pdf-muted)', textTransform: 'uppercase', letterSpacing: '.06em' }}>{k}</div>
              <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-.02em' }}>{v}</div>
            </div>
          ))}
        </div>
      </PdfHeader>

      {/* Visão geral */}
      <section className="pdf-avoid mb-6">
        <h2 className="pdf-h2">Visão da semana</h2>
        <div style={{ border: '1px solid var(--pdf-line)', borderRadius: 12, overflow: 'hidden' }}>
          {days.map((d, i) => (
            <div key={d} style={{ display: 'grid', gridTemplateColumns: '112px 46px 1fr', gap: 10, alignItems: 'center', padding: '7px 12px', borderTop: i ? '1px solid var(--pdf-line)' : 0, background: i % 2 ? '#fafafc' : '#fff' }}>
              <div style={{ fontWeight: 600 }}>{dayName(d)} <span style={{ color: 'var(--pdf-muted)', fontWeight: 400 }}>{formatBRShort(d)}</span></div>
              <div style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600, color: dayMin(d) ? 'var(--pdf-ink)' : 'var(--pdf-muted)' }}>{dayMin(d) ? formatHours(dayMin(d)) : '—'}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {byDay(d).length ? byDay(d).map((s) => <Chip key={s.id} color={sessionColor(s)}>{s.startTime} {s.subjectLabel}</Chip>) : <span style={{ color: 'var(--pdf-muted)' }}>Dia livre</span>}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Dias */}
      {days.filter((d) => byDay(d).length).map((d) => (
        <section key={d} className="mb-5">
          <div className="pdf-keep-next" style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', borderBottom: '2px solid var(--pdf-ink)', paddingBottom: 4, marginBottom: 9 }}>
            <h2 style={{ fontSize: 16.5, fontWeight: 700, letterSpacing: '-.01em' }}>{dayName(d)} <span style={{ fontWeight: 500, color: 'var(--pdf-muted)' }}>· {formatBR(d)}</span></h2>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--pdf-muted)' }}>{formatHours(dayMin(d))} · {byDay(d).length} sessão{byDay(d).length > 1 ? 'ões' : ''}</span>
          </div>
          <div style={{ display: 'grid', gap: 9 }}>
            {byDay(d).map((s) => <SessionBlock key={s.id} s={s} progress={progress} notes={notes} />)}
          </div>
        </section>
      ))}

      {/* Distribuição */}
      <section className="pdf-avoid mt-6">
        <h2 className="pdf-h2">Distribuição por disciplina</h2>
        <div style={{ border: '1px solid var(--pdf-line)', borderRadius: 12, padding: '10px 14px', display: 'grid', gap: 7 }}>
          {subjects.map(([label, v]) => (
            <div key={label} style={{ display: 'grid', gridTemplateColumns: '210px 1fr 44px', gap: 10, alignItems: 'center' }}>
              <span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 }}><i style={{ width: 9, height: 9, borderRadius: 3, background: v.color, display: 'inline-block', flex: 'none' }} />{label}</span>
              <div style={{ height: 8, borderRadius: 99, background: '#eef0f4' }}><div style={{ width: `${(v.min / (subjects[0][1].min || 1)) * 100}%`, height: '100%', borderRadius: 99, background: v.color }} /></div>
              <span style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatHours(v.min)}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--pdf-line)', paddingTop: 7, fontWeight: 700 }}><span>Total</span><span>{formatHours(totalMin)}</span></div>
        </div>
      </section>
      {w.notes && <p className="mt-4 text-[12.5px]" style={{ color: 'var(--pdf-muted)' }}><b>Observações:</b> {w.notes}</p>}
      <PdfFooter />
    </PrintPage>
  );
}

function SessionBlock({ s, progress, notes }: { s: SSession; progress: boolean; notes: boolean }) {
  const color = sessionColor(s);
  const dur = durationMin(s.startTime, s.endTime);
  const act = (ACTIVITY_LABEL as Record<string, string>)[s.activityType as ActivityType];
  const st = isStatus(s.status) ? s.status : 'PENDING';
  return (
    <article className="pdf-avoid" style={{ display: 'grid', gridTemplateColumns: '86px 1fr', border: '1px solid var(--pdf-line)', borderLeft: `5px solid ${color}`, borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
      <div style={{ background: `${color}14`, padding: '10px 10px', borderRight: '1px solid var(--pdf-line)' }}>
        <div style={{ fontSize: 15, fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>{s.startTime}</div>
        <div style={{ fontSize: 12, color: 'var(--pdf-muted)', fontVariantNumeric: 'tabular-nums' }}>até {s.endTime}</div>
        <div style={{ marginTop: 6, fontSize: 11.5, fontWeight: 700, color }}>{formatHours(dur)}</div>
      </div>
      <div style={{ padding: '9px 14px 10px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '3px 8px' }}>
          <h3 style={{ fontSize: 14.5, fontWeight: 700, color }}>{s.subjectLabel}</h3>
          {act && <span style={{ fontSize: 11, color: 'var(--pdf-muted)', border: '1px solid var(--pdf-line)', borderRadius: 5, padding: '0 6px' }}>{act}</span>}
          {s.isRecovery && <span style={{ fontSize: 11, color: '#b45309', background: '#fffbeb', borderRadius: 5, padding: '0 6px' }}>Recuperação</span>}
          {s.teacher && <span style={{ fontSize: 12, color: 'var(--pdf-muted)' }}>Prof. {s.teacher}</span>}
          {progress && st !== 'PENDING' && <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 600, color: st === 'DONE' ? '#059669' : st === 'SKIPPED' ? '#dc2626' : '#d97706' }}>{STATUS_LABEL[st]}</span>}
        </div>
        {s.items.length > 0 ? (
          <ul style={{ margin: '6px 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: 2 }}>
            {s.items.map((i) => (
              <li key={i.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <Box status={i.status} show={progress} />
                <span style={{ flex: 1 }}>
                  {i.title}
                  {i.teacher && i.teacher !== s.teacher && <span style={{ color: 'var(--pdf-muted)' }}> — Prof. {i.teacher}</span>}
                  {notes && i.notes && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--pdf-muted)' }}>↳ {i.notes}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : <div style={{ marginTop: 4, color: 'var(--pdf-muted)', fontSize: 12.5 }}>Sem conteúdos detalhados.</div>}
        {notes && s.notes && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--pdf-muted)', background: 'var(--pdf-soft)', borderRadius: 6, padding: '4px 8px' }}>{s.notes}</div>}
      </div>
    </article>
  );
}
