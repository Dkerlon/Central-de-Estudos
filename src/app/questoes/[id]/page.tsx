'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowLeft, Check, Clock, Eye, EyeOff, History, Pencil, PenLine, Play, Trash2, X as XIcon } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { api, refreshAll, useApi } from '@/lib/api';
import { ERROR_REASONS, OUTCOMES, label } from '@/lib/constants';
import { formatDuration } from '@/lib/dates';
import type { Attempt, QuestionDetail } from '@/lib/types';
import { pctText } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, Stat, SubjectBadge, useConfirm } from '@/components/ui';
import { RichView } from '@/components/editor';
import { MathText, Latex } from '@/components/math';
import { DifficultyBadge, StarButton } from '@/components/question-bits';
import { FormulaCard } from '@/components/formula-card';

export default function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = React.use(params);
  const router = useRouter();
  const confirm = useConfirm();
  const { data: q, error, mutate } = useApi<QuestionDetail>(`/api/questions/${id}`);
  const [busy, setBusy] = React.useState(false);
  const [compare, setCompare] = React.useState<string[]>([]);
  // O gabarito nunca aparece sozinho: só após o clique em “Mostrar gabarito”.
  const [showAnswer, setShowAnswer] = React.useState(false);

  if (error) return <ErrorState message={error.message} />;
  if (!q) return <Skeleton className="h-[500px]" />;

  const open = q.attempts.find((a) => a.status === 'IN_PROGRESS');
  const finished = q.attempts.filter((a) => a.status === 'FINISHED');

  const startAttempt = async (forceNew: boolean) => {
    if (open && !forceNew) { router.push(`/questoes/${id}/resolver?tentativa=${open.id}`); return; }
    setBusy(true);
    try {
      const a = await api<Attempt>(`/api/questions/${id}/attempts`, { method: 'POST' });
      await refreshAll();
      router.push(`/questoes/${id}/resolver?tentativa=${a.id}`);
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  };

  const remove = async () => {
    if (!(await confirm({ title: 'Excluir questão?', description: 'A questão vai para a lixeira (Configurações → Lixeira) com todo o histórico de tentativas, e pode ser restaurada depois.', confirmLabel: 'Excluir', danger: true }))) return;
    try { await api(`/api/questions/${id}`, { method: 'DELETE' }); toast.success('Questão movida para a lixeira.'); await refreshAll(); router.push('/questoes'); } catch (e) { toast.error((e as Error).message); }
  };

  const deleteAttempt = async (a: Attempt) => {
    if (!(await confirm({ title: `Excluir tentativa ${a.number}?`, description: 'A resolução e o tempo desta tentativa serão apagados definitivamente.', confirmLabel: 'Excluir tentativa', danger: true }))) return;
    try { await api(`/api/attempts/${a.id}`, { method: 'DELETE' }); toast.success('Tentativa excluída.'); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };

  const chart = finished.map((a) => ({ n: `#${a.number}`, minutos: +(a.elapsedMs / 60000).toFixed(2), acertou: a.isCorrect }));
  const s = q.stats;
  const compared = q.attempts.filter((a) => compare.includes(a.id));

  return (
    <>
      <PageHeader
        back={<Link href="/questoes" className="mb-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> Questões</Link>}
        title={<span className="flex items-center gap-2">{q.title}<StarButton on={q.favorite} onClick={async () => { await api(`/api/questions/${id}`, { method: 'PATCH', body: { favorite: !q.favorite } }); await mutate(); void refreshAll(); }} /></span>}
        subtitle={<span className="flex flex-wrap items-center gap-1.5"><SubjectBadge subject={q.subject} /><DifficultyBadge value={q.difficulty} />{q.topic && <Badge>{q.topic.name}{q.subtopic ? ` › ${q.subtopic.name}` : ''}</Badge>}{[q.source, q.institution, q.year].filter(Boolean).join(' · ') && <span className="text-[12.5px]">{[q.source, q.institution, q.year].filter(Boolean).join(' · ')}</span>}{q.tags.map((t) => <Badge key={t.id}>#{t.name}</Badge>)}</span>}
        actions={<>
          <Link href={`/questoes/${id}/editar`}><Button><Pencil className="h-4 w-4" /> Editar</Button></Link>
          <Button variant="ghost" onClick={remove} className="text-danger"><Trash2 className="h-4 w-4" /> Excluir</Button>
          {open && <Button variant="outline" loading={busy} onClick={() => startAttempt(true)}>Nova tentativa</Button>}
          <Button variant="primary" loading={busy} onClick={() => startAttempt(false)}><Play className="h-4 w-4" /> {open ? `Continuar tentativa ${open.number}` : finished.length ? 'Resolver novamente' : 'Resolver'}</Button>
        </>}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card className="p-5">
            {(q.correctOption || q.justification) && (
              <div className="mb-3 flex justify-end">
                <Button size="sm" variant={showAnswer ? 'secondary' : 'outline'} onClick={() => setShowAnswer((v) => !v)} aria-pressed={showAnswer} title={showAnswer ? 'O gabarito está visível' : 'O gabarito está oculto'}>
                  {showAnswer ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {showAnswer ? 'Ocultar gabarito' : 'Mostrar gabarito'}
                </Button>
              </div>
            )}
            <RichView html={q.statementHtml} empty={<p className="text-muted">Sem enunciado.</p>} />
            {q.kind === 'OBJECTIVE' && (
              <ul className="mt-4 space-y-2">
                {q.options.map((o) => (
                  <li key={o.id} className={cn('flex items-start gap-3 rounded-lg border px-3 py-2', showAnswer && o.label === q.correctOption ? 'border-success/50 bg-success-soft' : 'border-border')}>
                    <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[12px] font-semibold', showAnswer && o.label === q.correctOption ? 'bg-success text-white' : 'bg-subtle')}>{o.label}</span>
                    <span className="pt-px"><MathText text={o.text} /></span>
                    {showAnswer && o.label === q.correctOption && <Check className="ml-auto h-4 w-4 shrink-0 text-success" />}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {showAnswer && q.justification && (
            <Card className="p-5">
              <h2 className="mb-2 text-[14px] font-semibold">{q.kind === 'OBJECTIVE' ? `Justificativa — gabarito ${q.correctOption ?? ''}` : 'Resposta esperada'}</h2>
              <RichView html={q.justification} />
            </Card>
          )}

          <section>
            <h2 className="mb-2 text-[15px] font-semibold">Fórmulas-chave e macetes ({q.formulas.length})</h2>
            {q.formulas.length === 0 ? <p className="text-[13.5px] text-muted">Nenhuma fórmula vinculada. <Link className="text-primary underline" href={`/questoes/${id}/editar`}>Vincular agora</Link>.</p> : <div className="space-y-3">{q.formulas.map((f) => <FormulaCard key={f.id} formula={f} compact />)}</div>}
          </section>

          <section>
            <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold"><History className="h-4 w-4" /> Histórico de tentativas</h2>
            {q.attempts.length === 0 ? <EmptyState icon={PenLine} title="Nenhuma tentativa ainda" description="Clique em “Resolver” para abrir o ambiente de resolução com cronômetro e editor de fórmulas." action={<Button variant="primary" onClick={() => startAttempt(false)}><Play className="h-4 w-4" /> Resolver</Button>} /> : (
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead className="bg-subtle text-left text-[12px] text-muted"><tr><th className="px-3 py-2"></th><th className="px-3 py-2">Tentativa</th><th className="px-3 py-2">Data</th><th className="px-3 py-2">Tempo</th><th className="px-3 py-2">Resposta</th><th className="px-3 py-2">Resultado</th><th className="px-3 py-2"></th></tr></thead>
                    <tbody>
                      {[...q.attempts].reverse().map((a) => (
                        <tr key={a.id} className="border-t border-border">
                          <td className="px-3 py-2"><input type="checkbox" aria-label={`Comparar tentativa ${a.number}`} checked={compare.includes(a.id)} onChange={(e) => setCompare((c) => (e.target.checked ? [...c, a.id].slice(-3) : c.filter((x) => x !== a.id)))} className="accent-[var(--primary)]" /></td>
                          <td className="px-3 py-2 font-medium">#{a.number}</td>
                          <td className="px-3 py-2 text-muted">{new Date(a.finishedAt ?? a.startedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                          <td className="px-3 py-2 tabular-nums">{formatDuration(a.elapsedMs)}</td>
                          <td className="px-3 py-2">{a.selectedOption ?? '—'}</td>
                          <td className="px-3 py-2">{a.status === 'IN_PROGRESS' ? <Badge tone="primary">em andamento</Badge> : a.outcome ? <Badge tone={a.isCorrect === true ? 'success' : a.isCorrect === false ? 'danger' : 'warn'}>{label(OUTCOMES, a.outcome)}</Badge> : <Badge>estudo</Badge>}{a.errorReason && <div className="mt-0.5 text-[11.5px] text-muted">{label(ERROR_REASONS, a.errorReason)}</div>}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap"><Link href={`/questoes/${id}/resolver?tentativa=${a.id}`} className="text-primary hover:underline">Abrir</Link><button onClick={() => deleteAttempt(a)} aria-label={`Excluir tentativa ${a.number}`} className="ml-2 text-muted hover:text-danger"><Trash2 className="inline h-3.5 w-3.5" /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            {compared.length >= 2 && (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {compared.map((a) => (
                  <Card key={a.id} className="p-4">
                    <div className="mb-2 flex items-center justify-between"><b>Tentativa #{a.number}</b><span className="text-[12.5px] text-muted tabular-nums">{formatDuration(a.elapsedMs)} · {a.selectedOption ?? 'sem resposta'}</span></div>
                    <RichView html={a.solutionHtml} empty={<p className="text-[13px] text-muted">Sem resolução escrita.</p>} />
                    {a.difficultyNotes && <p className="mt-2 border-t border-border pt-2 text-[13px]"><b>Dificuldades:</b> {a.difficultyNotes}</p>}
                    {a.errorNote && <p className="mt-1 text-[13px]"><b>Sobre o erro:</b> {a.errorNote}</p>}
                  </Card>
                ))}
              </div>
            )}
            {compared.length === 1 && <p className="mt-2 text-[12.5px] text-muted">Selecione ao menos duas tentativas para compará-las lado a lado.</p>}
          </section>
        </div>

        <aside className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Tentativas" value={s.attempts} icon={History} />
            <Stat label="Taxa de acerto" value={pctText(s.rate)} tone={s.rate === null ? undefined : s.rate >= 0.7 ? 'success' : 'danger'} icon={Check} />
            <Stat label="Acertos" value={s.hits} tone="success" icon={Check} />
            <Stat label="Erros" value={s.misses} tone="danger" icon={XIcon} />
            <Stat label="Tempo médio" value={s.avgMs ? formatDuration(s.avgMs) : '—'} icon={Clock} />
            <Stat label="Melhor tempo" value={s.bestMs ? formatDuration(s.bestMs) : '—'} icon={Clock} tone="primary" />
          </div>
          <Card className="p-4 text-[13px]">
            <div className="flex justify-between"><span className="text-muted">Última tentativa</span><span>{s.lastAttemptAt ? new Date(s.lastAttemptAt).toLocaleDateString('pt-BR') : '—'}</span></div>
          </Card>
          {chart.length >= 2 && (
            <Card className="p-4">
              <h3 className="mb-2 text-[13px] font-semibold">Evolução do tempo (min)</h3>
              <div className="h-[170px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chart} margin={{ left: -20, right: 8, top: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="n" tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} formatter={(v) => [`${v} min`, 'Tempo']} />
                    {s.avgMs && <ReferenceLine y={+(s.avgMs / 60000).toFixed(2)} stroke="var(--muted)" strokeDasharray="4 4" />}
                    <Line type="monotone" dataKey="minutos" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3.5, fill: 'var(--primary)' }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">{chart.map((c) => <Badge key={c.n} tone={c.acertou === true ? 'success' : c.acertou === false ? 'danger' : 'neutral'}>{c.n}</Badge>)}</div>
            </Card>
          )}
          {q.formulas.some((f) => f.isApproximation) && <Card className="border-warn/40 bg-warn-soft p-3 text-[12.5px] text-warn"><Latex>{'\\approx'}</Latex> Esta questão usa uma técnica de <b>aproximação</b>, não uma igualdade exata.</Card>}
        </aside>
      </div>
    </>
  );
}
