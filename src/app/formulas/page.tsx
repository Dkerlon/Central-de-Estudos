'use client';
import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Search, Sigma, X } from 'lucide-react';
import { api, qsOf, refreshAll, useApi } from '@/lib/api';
import { FORMULA_KINDS } from '@/lib/constants';
import type { FormulaItem, TagLite } from '@/lib/types';
import { Button, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton, SubjectIcon, Switch, useConfirm } from '@/components/ui';
import { FormulaCard } from '@/components/formula-card';
import { FormulaDialog } from '@/components/formula-form';
import { useSubjects } from '@/components/pickers';

export default function FormulasPage() {
  return <React.Suspense fallback={<Skeleton className="h-96" />}><Inner /></React.Suspense>;
}

function Inner() {
  const sp = useSearchParams();
  const confirm = useConfirm();
  const [q, setQ] = React.useState('');
  const [dq, setDq] = React.useState('');
  const [f, setF] = React.useState({ subjectId: '', topicId: '', kind: '', tag: '', approx: false });
  const [dialog, setDialog] = React.useState<{ open: boolean; editing: FormulaItem | null }>({ open: sp.get('novo') === '1', editing: null });
  React.useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  const { data: subjects } = useSubjects();
  const { data: tags } = useApi<TagLite[]>('/api/tags');
  const { data, error, isLoading, mutate } = useApi<FormulaItem[]>(`/api/formulas${qsOf({ q: dq, ...f })}`);
  const focusId = sp.get('id');

  React.useEffect(() => {
    if (focusId && data) document.getElementById(`f-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focusId, data]);

  const topics = subjects?.find((s) => s.id === f.subjectId)?.topics.filter((t) => !t.parentId) ?? [];
  const groups = React.useMemo(() => {
    const m = new Map<string, { name: string; color: string; icon: string; items: FormulaItem[] }>();
    for (const x of data ?? []) {
      const key = x.subject?.id ?? 'none';
      if (!m.has(key)) m.set(key, { name: x.subject?.name ?? 'Sem matéria', color: x.subject?.color ?? '#94a3b8', icon: x.subject?.icon ?? 'book-open', items: [] });
      m.get(key)!.items.push(x);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [data]);

  const remove = async (x: FormulaItem) => {
    if (!(await confirm({ title: `Excluir “${x.name}”?`, description: x.questionCount ? `Ela está vinculada a ${x.questionCount} questão(ões); o vínculo será desfeito. Pode ser restaurada em Configurações → Lixeira.` : 'Pode ser restaurada em Configurações → Lixeira.', confirmLabel: 'Excluir', danger: true }))) return;
    try { await api(`/api/formulas/${x.id}`, { method: 'DELETE' }); toast.success('Fórmula excluída.'); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };

  const filtered = !!(dq || f.subjectId || f.topicId || f.kind || f.tag || f.approx);

  return (
    <>
      <PageHeader title="Fórmulas e macetes" subtitle="Biblioteca de consulta rápida, independente das questões." actions={<Button variant="primary" onClick={() => setDialog({ open: true, editing: null })}><Plus className="h-4 w-4" /> Nova fórmula</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar por nome, fórmula, descrição…" className="pl-9" aria-label="Pesquisar fórmulas" /></div>
        <Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value, topicId: '' })} className="w-auto" aria-label="Matéria"><option value="">Todas as matérias</option>{subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Select value={f.topicId} disabled={!f.subjectId} onChange={(e) => setF({ ...f, topicId: e.target.value })} className="w-auto" aria-label="Assunto"><option value="">Todos os assuntos</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className="w-auto" aria-label="Tipo"><option value="">Todos os tipos</option>{FORMULA_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select>
        <Select value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })} className="w-auto" aria-label="Etiqueta"><option value="">Todas as etiquetas</option>{tags?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        <Switch checked={f.approx} onChange={(v) => setF({ ...f, approx: v })} label="Só aproximações" />
        {filtered && <Button size="sm" variant="ghost" onClick={() => { setQ(''); setF({ subjectId: '', topicId: '', kind: '', tag: '', approx: false }); }}><X className="h-3.5 w-3.5" /> Limpar</Button>}
      </div>

      {error ? <ErrorState message={error.message} onRetry={() => mutate()} />
        : isLoading && !data ? <div className="grid gap-3 lg:grid-cols-2"><Skeleton className="h-52" /><Skeleton className="h-52" /></div>
        : !data?.length ? (filtered ? <EmptyState icon={Search} title="Nada encontrado" description="Nenhuma fórmula corresponde à busca ou aos filtros atuais." /> : <EmptyState icon={Sigma} title="Sua biblioteca está vazia" description="Cadastre fórmulas, macetes e técnicas de resolução para consultar rapidamente e vincular às questões." action={<Button variant="primary" onClick={() => setDialog({ open: true, editing: null })}><Plus className="h-4 w-4" /> Cadastrar primeira fórmula</Button>} />)
        : (
          <div className="space-y-8">
            {groups.map((g) => (
              <section key={g.name}>
                <h2 className="mb-3 flex items-center gap-2 text-[14px] font-semibold"><span className="flex h-6 w-6 items-center justify-center rounded-md" style={{ background: `${g.color}22` }}><SubjectIcon name={g.icon} className="h-3.5 w-3.5" style={{ color: g.color }} /></span>{g.name}<span className="text-[12px] font-normal text-muted">{g.items.length}</span></h2>
                <div className="grid gap-3 lg:grid-cols-2">
                  {g.items.map((x) => <div key={x.id} id={`f-${x.id}`} className={x.id === focusId ? 'rounded-xl ring-2 ring-primary' : ''}><FormulaCard formula={x} onEdit={() => setDialog({ open: true, editing: x })} onDelete={() => remove(x)} /></div>)}
                </div>
              </section>
            ))}
          </div>
        )}
      <FormulaDialog open={dialog.open} editing={dialog.editing} onClose={() => setDialog({ open: false, editing: null })} onSaved={() => mutate()} />
    </>
  );
}
