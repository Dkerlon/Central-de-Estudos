'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ChevronRight, Library, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, refreshAll } from '@/lib/api';
import { SUBJECT_COLORS, SUBJECT_ICONS } from '@/lib/constants';
import type { SubjectFull } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, SubjectIcon, useConfirm } from '@/components/ui';
import { useSubjects } from '@/components/pickers';

export default function SubjectsPage() {
  const confirm = useConfirm();
  const { data, error, isLoading, mutate } = useSubjects();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [dialog, setDialog] = React.useState<{ open: boolean; subject: SubjectFull | null }>({ open: false, subject: null });
  const selected = data?.find((s) => s.id === selectedId) ?? data?.[0] ?? null;

  const removeSubject = async (s: SubjectFull) => {
    const n = s._count.questions + s._count.lessons + s._count.formulas;
    if (!(await confirm({ title: `Excluir a matéria “${s.name}”?`, description: n ? `${s._count.questions} questão(ões), ${s._count.lessons} aula(s) e ${s._count.formulas} fórmula(s) continuarão existindo, mas ficarão “sem matéria”. Os assuntos desta matéria serão removidos.` : 'Os assuntos e subassuntos desta matéria também serão removidos.', confirmLabel: 'Excluir matéria', danger: true }))) return;
    try { await api(`/api/subjects/${s.id}`, { method: 'DELETE' }); toast.success('Matéria excluída.'); setSelectedId(null); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <PageHeader title="Matérias e assuntos" subtitle="Organize qualquer disciplina em matérias → assuntos → subassuntos. Tudo é editável." actions={<Button variant="primary" onClick={() => setDialog({ open: true, subject: null })}><Plus className="h-4 w-4" /> Nova matéria</Button>} />
      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : isLoading && !data ? <Skeleton className="h-96" />
        : !data?.length ? <EmptyState icon={Library} title="Nenhuma matéria cadastrada" description="Crie sua primeira matéria (ex.: Matemática, Direito Constitucional, Inglês) para organizar questões, fórmulas e aulas." action={<Button variant="primary" onClick={() => setDialog({ open: true, subject: null })}><Plus className="h-4 w-4" /> Nova matéria</Button>} />
        : (
          <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            <div className="space-y-1.5">
              {data.map((s) => (
                <button key={s.id} onClick={() => setSelectedId(s.id)} className={cn('flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition', selected?.id === s.id ? 'border-primary bg-primary-soft/60' : 'border-border bg-card hover:border-primary/40')}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: `${s.color}22` }}><SubjectIcon name={s.icon} className="h-[18px] w-[18px]" style={{ color: s.color }} /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{s.name}</span><span className="text-[12px] text-muted">{s._count.questions} questões · {s._count.lessons} aulas · {s._count.formulas} fórmulas</span></span>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </button>
              ))}
            </div>
            {selected && <SubjectPanel key={selected.id} subject={selected} onEdit={() => setDialog({ open: true, subject: selected })} onDelete={() => removeSubject(selected)} onChanged={() => { void mutate(); void refreshAll(); }} />}
          </div>
        )}
      <SubjectDialog open={dialog.open} subject={dialog.subject} onClose={() => setDialog({ open: false, subject: null })} onSaved={(s) => { setSelectedId(s.id); void mutate(); void refreshAll(); }} />
    </>
  );
}

function SubjectPanel({ subject, onEdit, onDelete, onChanged }: { subject: SubjectFull; onEdit: () => void; onDelete: () => void; onChanged: () => void }) {
  const confirm = useConfirm();
  const roots = subject.topics.filter((t) => !t.parentId);
  const [adding, setAdding] = React.useState<{ parentId: string | null } | null>(null);
  const [name, setName] = React.useState('');
  const [editing, setEditing] = React.useState<{ id: string; name: string } | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    try { await api('/api/topics', { body: { subjectId: subject.id, parentId: adding?.parentId ?? null, name: name.trim() } }); setName(''); setAdding(null); onChanged(); } catch (e) { toast.error((e as Error).message); }
  };
  const rename = async () => {
    if (!editing || !editing.name.trim()) return;
    try { await api(`/api/topics/${editing.id}`, { method: 'PATCH', body: { name: editing.name.trim() } }); setEditing(null); onChanged(); } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (id: string, label: string, hasChildren: boolean) => {
    if (!(await confirm({ title: `Excluir “${label}”?`, description: `${hasChildren ? 'Seus subassuntos também serão removidos. ' : ''}Questões, aulas e fórmulas vinculadas ficam sem assunto, mas não são apagadas.`, confirmLabel: 'Excluir', danger: true }))) return;
    try { await api(`/api/topics/${id}`, { method: 'DELETE' }); onChanged(); } catch (e) { toast.error((e as Error).message); }
  };

  const renderTopic = (t: SubjectFull['topics'][number], depth: number): React.ReactNode => {
    const kids = subject.topics.filter((x) => x.parentId === t.id);
    return (
      <div>
        <div className={cn('group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-subtle', depth && 'ml-6')}>
          <span className={cn('h-1.5 w-1.5 rounded-full', depth ? 'bg-muted/50' : 'bg-primary')} />
          {editing?.id === t.id ? (
            <Input autoFocus value={editing.name} onChange={(e) => setEditing({ id: t.id, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void rename(); if (e.key === 'Escape') setEditing(null); }} onBlur={rename} className="h-8" />
          ) : (
            <Link href={`/questoes?${depth ? 'subtopicId' : 'topicId'}=${t.id}&subjectId=${subject.id}`} className="flex-1 text-[13.5px] hover:text-primary">{t.name}</Link>
          )}
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
            {!depth && <button onClick={() => { setAdding({ parentId: t.id }); setName(''); }} className="rounded p-1 text-muted hover:bg-card hover:text-fg" title="Adicionar subassunto" aria-label="Adicionar subassunto"><Plus className="h-3.5 w-3.5" /></button>}
            <button onClick={() => setEditing({ id: t.id, name: t.name })} className="rounded p-1 text-muted hover:bg-card hover:text-fg" title="Renomear" aria-label="Renomear"><Pencil className="h-3.5 w-3.5" /></button>
            <button onClick={() => remove(t.id, t.name, kids.length > 0)} className="rounded p-1 text-muted hover:bg-danger-soft hover:text-danger" title="Excluir" aria-label="Excluir"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        </div>
        {kids.map((k) => <React.Fragment key={k.id}>{renderTopic(k, 1)}</React.Fragment>)}
        {adding?.parentId === t.id && renderAdd()}
      </div>
    );
  };
  const renderAdd = () => (
    <div className="ml-6 flex items-center gap-2 py-1"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void add(); if (e.key === 'Escape') setAdding(null); }} placeholder={adding?.parentId ? 'Nome do subassunto' : 'Nome do assunto'} className="h-8" /><Button size="sm" variant="primary" onClick={add}>Adicionar</Button><Button size="sm" variant="ghost" onClick={() => setAdding(null)}>Cancelar</Button></div>
  );

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: `${subject.color}22` }}><SubjectIcon name={subject.icon} className="h-5 w-5" style={{ color: subject.color }} /></span>
        <div className="min-w-0 flex-1"><h2 className="truncate text-[17px] font-semibold">{subject.name}</h2><p className="text-[12.5px] text-muted">{roots.length} assunto(s) · {subject.topics.length - roots.length} subassunto(s)</p></div>
        <Button variant="outline" size="sm" onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> Editar</Button>
        <Button variant="ghost" size="sm" className="text-danger" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /> Excluir</Button>
      </div>
      <div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-semibold text-muted uppercase">Assuntos</h3><Button size="sm" variant="outline" onClick={() => { setAdding({ parentId: null }); setName(''); }}><Plus className="h-3.5 w-3.5" /> Assunto</Button></div>
      {adding && adding.parentId === null && renderAdd()}
      {roots.length === 0 && !adding ? <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted">Nenhum assunto ainda. Adicione o primeiro (ex.: “Funções”) e depois seus subassuntos.</p> : roots.map((t) => <React.Fragment key={t.id}>{renderTopic(t, 0)}</React.Fragment>)}
    </Card>
  );
}

function SubjectDialog({ open, subject, onClose, onSaved }: { open: boolean; subject: SubjectFull | null; onClose: () => void; onSaved: (s: { id: string }) => void }) {
  const [name, setName] = React.useState('');
  const [color, setColor] = React.useState(SUBJECT_COLORS[0]);
  const [icon, setIcon] = React.useState('book-open');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (open) { setName(subject?.name ?? ''); setColor(subject?.color ?? SUBJECT_COLORS[0]); setIcon(subject?.icon ?? 'book-open'); setErr(''); } }, [open, subject]);
  const save = async () => {
    if (!name.trim()) { setErr('Informe o nome da matéria.'); return; }
    setBusy(true);
    try {
      const s = await api<{ id: string }>(subject ? `/api/subjects/${subject.id}` : '/api/subjects', { method: subject ? 'PATCH' : 'POST', body: { name: name.trim(), color, icon } });
      toast.success(subject ? 'Matéria atualizada.' : 'Matéria criada.');
      onSaved(s);
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={subject ? 'Editar matéria' : 'Nova matéria'} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={save}>Salvar</Button></>}>
      <div className="space-y-4">
        <Field label="Nome" required error={err}><Input value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && save()} autoFocus placeholder="Ex.: Matemática" /></Field>
        <Field label="Cor"><div className="flex flex-wrap gap-2">{SUBJECT_COLORS.map((c) => <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => setColor(c)} className={cn('h-7 w-7 rounded-full border-2', color === c ? 'border-fg' : 'border-transparent')} style={{ background: c }} />)}</div></Field>
        <Field label="Ícone"><div className="flex flex-wrap gap-1.5">{SUBJECT_ICONS.map((i) => <button key={i} type="button" aria-label={`Ícone ${i}`} onClick={() => setIcon(i)} className={cn('flex h-9 w-9 items-center justify-center rounded-lg border', icon === i ? 'border-primary bg-primary-soft' : 'border-border hover:bg-subtle')}><SubjectIcon name={i} className="h-4 w-4" style={icon === i ? { color } : undefined} /></button>)}</div></Field>
      </div>
    </Dialog>
  );
}
