'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { ApiErr, api, refreshAll, useApi } from '@/lib/api';
import { formatBRShort } from '@/lib/dates';
import { ACTIVITY_LABEL, durationMin, formatHours, subjectColor, type ActivityType } from '@/lib/schedule';
import { parseScheduleText, type ParsedSchedule } from '@/lib/schedule-import';
import { Badge, Button, Card, PageHeader, Segmented, Textarea } from '@/components/ui';
import { WeekForm, suggestNextWeek, validateWeek, weekPayload, type WeekDraft } from '@/components/schedule-forms';
import { dayName, type SWeek, type SWeekLite } from '@/components/schedule-bits';

const EXAMPLE = `SEMANA 1 — 13/12/2026 a 19/12/2026

SEGUNDA-FEIRA
07:00 – 10:00 | Matemática
* Conjuntos numéricos: Racionais.
* Questões de conjuntos.

18:00 – 21:00 | Interpretação de texto
* O que é texto — Prof. João Filho.
* Signo, código, língua e linguagem — Prof. Noslen.

TERÇA-FEIRA
07:00 – 10:00
Biologia
* Características gerais dos seres vivos.
* Homeostase e metabolismo.`;

export default function NewWeekPage() {
  const [mode, setMode] = React.useState<'manual' | 'texto'>('manual');
  return (
    <>
      <PageHeader back={<Link href="/cronograma" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Cronograma</Link>}
        title="Nova semana" subtitle="Cadastre manualmente ou cole a grade completa em texto — nada é salvo antes da sua confirmação."
        actions={<Segmented value={mode} onChange={setMode} options={[{ value: 'manual', label: 'Cadastro manual' }, { value: 'texto', label: 'Importar por texto' }]} />} />
      {mode === 'manual' ? <ManualWeek /> : <ImportText />}
    </>
  );
}

function ManualWeek() {
  const router = useRouter();
  const { data: weeks } = useApi<SWeekLite[]>('/api/schedule/weeks');
  const [d, setD] = React.useState<WeekDraft>({ name: '', number: '', total: '', startDate: '', endDate: '', notes: '' });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const seeded = React.useRef(false);
  React.useEffect(() => { if (weeks && !seeded.current) { seeded.current = true; setD(suggestNextWeek(weeks)); } }, [weeks]);
  const save = async () => {
    const e = validateWeek(d);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const w = await api<SWeek>('/api/schedule/weeks', { body: { ...weekPayload(d), reflection: '' } });
      toast.success('Semana criada. Agora adicione as sessões de cada dia.');
      await refreshAll();
      router.push(`/cronograma?semana=${w.id}`);
    } catch (err) { toast.error((err as Error).message); setBusy(false); }
  };
  return (
    <Card className="max-w-2xl space-y-4 p-5">
      <WeekForm value={d} onChange={setD} errors={errors} />
      <p className="text-[12.5px] text-muted">Depois de criar a semana você adiciona as sessões (dia, horário, matéria, conteúdos) diretamente na visão semanal.</p>
      <div className="flex justify-end gap-2"><Link href="/cronograma"><Button>Cancelar</Button></Link><Button variant="primary" loading={busy} onClick={save}>Criar semana</Button></div>
    </Card>
  );
}

type Conflict = { weekId: string; name: string; sessions: number };

function ImportText() {
  const router = useRouter();
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [conflict, setConflict] = React.useState<Conflict | null>(null);
  const parsed: ParsedSchedule | null = React.useMemo(() => (text.trim() ? parseScheduleText(text) : null), [text]);

  const submit = async (mode: 'create' | 'append' | 'replace') => {
    if (!parsed?.ok || !parsed.startDate || !parsed.endDate) return;
    setBusy(true);
    try {
      const body = {
        mode,
        week: { name: parsed.name, number: parsed.number, total: parsed.total, startDate: parsed.startDate, endDate: parsed.endDate },
        sessions: parsed.sessions.map((s) => ({ date: s.date, startTime: s.startTime, endTime: s.endTime, subjectLabel: s.subjectLabel, teacher: s.teacher, mainTopic: s.mainTopic, activityType: s.activityType, items: s.items })),
      };
      const w = await api<SWeek>('/api/schedule/import', { body });
      toast.success(`Semana importada: ${w.sessions.length} sessões.`);
      await refreshAll();
      router.push(`/cronograma?semana=${w.id}`);
    } catch (err) {
      if (err instanceof ApiErr && err.status === 409 && (err.details as Conflict | undefined)?.weekId) setConflict(err.details as Conflict);
      else toast.error((err as Error).message);
      setBusy(false);
    }
  };

  const byDate = new Map<string, ParsedSchedule['sessions']>();
  for (const s of parsed?.sessions ?? []) byDate.set(s.date ?? '?', [...(byDate.get(s.date ?? '?') ?? []), s]);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[14.5px] font-semibold">Cole o cronograma</h2>
          <Button size="sm" variant="ghost" onClick={() => { setText(EXAMPLE); setConflict(null); }}>Usar exemplo</Button>
        </div>
        <Textarea value={text} onChange={(e) => { setText(e.target.value); setConflict(null); }} rows={26} spellCheck={false} className="font-mono text-[12.5px] leading-relaxed" aria-label="Texto do cronograma"
          placeholder={'SEMANA 1 — 13/12/2026 a 19/12/2026\nSEGUNDA-FEIRA\n07:00 – 10:00 | Matemática\n* Conteúdo — Prof. Nome\n…'} />
        <p className="text-[12px] text-muted">Formato: cabeçalho <b>SEMANA N — dd/mm/aaaa a dd/mm/aaaa</b>, depois o dia, o horário com a matéria (<code>07:00 – 10:00 | Matemática</code> ou a matéria na linha seguinte) e os conteúdos em lista. Professor: <code>— Prof. Nome</code> no fim do conteúdo.</p>
      </Card>

      <div className="space-y-3">
        {!parsed ? (
          <Card className="p-6 text-center text-[13.5px] text-muted">A prévia estruturada aparece aqui assim que você colar o texto.</Card>
        ) : (
          <>
            <Card className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[14.5px] font-semibold">Prévia</h2>
                {parsed.ok ? <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> tudo identificado</Badge> : <Badge tone="warn"><AlertTriangle className="h-3 w-3" /> {parsed.issues.length} ponto(s) para corrigir</Badge>}
              </div>
              <div className="mt-1 text-[13px] text-muted">
                {parsed.name || 'Semana não identificada'}{parsed.total ? ` de ${parsed.total}` : ''} · {parsed.startDate && parsed.endDate ? `${formatBRShort(parsed.startDate)} a ${formatBRShort(parsed.endDate)}` : 'período não identificado'} · {parsed.sessions.length} sessões · {parsed.sessions.reduce((n, s) => n + s.items.length, 0)} conteúdos
              </div>
            </Card>

            {parsed.issues.length > 0 && (
              <Card className="border-warn/50 bg-warn-soft/40 p-4">
                <h3 className="mb-1.5 text-[13.5px] font-semibold text-warn">Corrija no texto ao lado</h3>
                <ul className="space-y-1 text-[13px]">
                  {parsed.issues.map((i, n) => <li key={n}><b className="tabular-nums">Linha {i.line}:</b> {i.message}{i.text && <code className="mt-0.5 block truncate rounded bg-card px-1.5 py-0.5 text-[12px]">{i.text}</code>}</li>)}
                </ul>
              </Card>
            )}

            {[...byDate].map(([date, list]) => (
              <Card key={date} className="p-3">
                <div className="mb-1.5 text-[13px] font-semibold">{date === '?' ? 'Sem data identificada' : `${dayName(date)} — ${formatBRShort(date)}`}</div>
                <div className="space-y-1.5">
                  {list.map((s) => {
                    const c = subjectColor(s.subjectLabel);
                    return (
                      <div key={s.line} className="rounded-lg border border-border p-2" style={{ borderLeft: `3px solid ${c}` }}>
                        <div className="flex flex-wrap items-center gap-2 text-[12.5px] tabular-nums text-muted">
                          <b className="text-fg">{s.startTime} – {s.endTime}</b>{s.startTime && s.endTime && formatHours(durationMin(s.startTime, s.endTime))}
                          <span className="text-[11px]">{ACTIVITY_LABEL[s.activityType as ActivityType]}</span>
                        </div>
                        <div className="text-[13.5px] font-bold uppercase" style={{ color: c }}>{s.subjectLabel || <span className="text-danger normal-case">matéria não identificada</span>}{s.mainTopic && <span className="ml-2 text-[12px] font-normal text-muted normal-case">{s.mainTopic}</span>}</div>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13px]">
                          {s.items.map((i, n) => <li key={n}>{i.title}{i.teacher && <span className="text-muted"> · Prof. {i.teacher}</span>}</li>)}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}

            {conflict && (
              <Card className="border-danger/40 bg-danger-soft/40 p-4">
                <h3 className="text-[14px] font-semibold text-danger">Já existe uma semana neste período</h3>
                <p className="mt-1 text-[13px]">“{conflict.name}” possui {conflict.sessions} sessões. Nada foi alterado. Escolha:</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="outline" loading={busy} onClick={() => submit('append')}>Acrescentar sessões à semana existente</Button>
                  <Button variant="danger" loading={busy} onClick={() => submit('replace')}>Substituir (apaga as {conflict.sessions} sessões e o progresso)</Button>
                  <Button variant="ghost" onClick={() => setConflict(null)}>Cancelar</Button>
                </div>
              </Card>
            )}

            <div className="flex justify-end gap-2">
              <Link href="/cronograma"><Button>Cancelar</Button></Link>
              <Button variant="primary" loading={busy && !conflict} disabled={!parsed.ok || !!conflict} onClick={() => submit('create')}>Confirmar e salvar semana</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
