'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AlertTriangle, Check, CheckCheck, Loader2, Pencil, RefreshCw, Sparkles, Square, Trash2, X } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { CATEGORY_NAME, GEN_COUNTS, type FcCategory, type GenCard, type Generation } from '@/lib/flashcards';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, Field, Segmented, Select, Spinner, Textarea, useConfirm } from './ui';
import { SubjectTopicSelect, TagInput } from './pickers';
import { FcText, useDecks } from './flashcard-bits';

type LessonRow = { id: string; title: string; studiedOn: string; subjectId: string | null; summaryHtml?: string };
type ClaudeCheck = { installed: boolean; version: string; loggedIn: boolean; method: string; error: string; hint: string };

/** Aviso claro quando o Claude CLI não está disponível; nunca bloqueia os demais módulos. */
export function ClaudeNotice() {
  const { data } = useApi<ClaudeCheck>('/api/flashcards/claude', { revalidateOnFocus: false });
  if (!data || (data.installed && data.loggedIn)) return null;
  return (
    <Card className="mb-4 flex items-start gap-3 border-warn/40 bg-warn-soft/50 p-4 text-[13.5px]">
      <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-warn" />
      <div><b>{data.installed ? 'Claude CLI sem login.' : 'Claude CLI não encontrado.'}</b> {data.error} {data.hint}{' '}
        <Link href="/configuracoes#claude" className="font-medium text-primary hover:underline">Verificar em Configurações</Link></div>
    </Card>
  );
}

/** Quebra o campo de tópicos (uma linha por tópico; aceita marcadores) em uma lista limpa. */
export const parseTopics = (t: string) => t.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, 30);

/* ----------------------------- Formulário de geração ----------------------------- */

export function GenerateForm({ lesson, initialCategory = 'THEORY', onStarted, compact }: { lesson?: { id: string; title: string; subjectId?: string | null }; initialCategory?: FcCategory; onStarted: (g: Generation) => void; compact?: boolean }) {
  const [category, setCategory] = React.useState<FcCategory>(initialCategory);
  const [count, setCount] = React.useState(10);
  const [instructions, setInstructions] = React.useState('');
  const [topics, setTopics] = React.useState('');
  const [subject, setSubject] = React.useState<{ subjectId: string | null; topicId: string | null; subtopicId: string | null }>({ subjectId: lesson?.subjectId ?? null, topicId: null, subtopicId: null });
  const [picked, setPicked] = React.useState<string[]>(lesson ? [lesson.id] : []);
  const [deckId, setDeckId] = React.useState('');
  const [model, setModel] = React.useState<'haiku' | 'sonnet' | 'opus'>('sonnet');
  const [effort, setEffort] = React.useState('medium');
  const [busy, setBusy] = React.useState(false);
  const { data: decks } = useDecks();
  const { data: lessons } = useApi<LessonRow[]>(lesson || !subject.subjectId ? null : `/api/lessons?subjectId=${subject.subjectId}`);

  React.useEffect(() => { if (!lesson) setPicked([]); }, [subject.subjectId, lesson]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const list = parseTopics(topics);

  const start = async () => {
    if (busy) return;
    if (!lesson && !subject.subjectId) { toast.error('Escolha uma matéria (e, se quiser, as aulas que servirão de fonte).'); return; }
    setBusy(true);
    try {
      const g = await api<Generation>('/api/flashcards/generations', { body: { category, count, instructions, topics: list, lessonIds: lesson ? [lesson.id] : picked, subjectId: subject.subjectId, topicId: subject.topicId, deckId: deckId || null, model, effort } });
      onStarted(g);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {lesson ? (
        <p className="text-[13.5px] text-muted">Fonte: o resumo, os conceitos-chave e as anotações da aula <b className="text-fg">{lesson.title}</b>. O Claude usa só o que está nela e avisa quando um tópico não tem material suficiente.</p>
      ) : (
        <>
          <SubjectTopicSelect subjectId={subject.subjectId} topicId={subject.topicId} onChange={(v) => setSubject({ ...v, subtopicId: null })} />
          {subject.subjectId && (
            <Field label="Aulas de origem" hint={picked.length ? `${picked.length} aula(s) selecionada(s)` : 'Sem seleção: o Claude usa as aulas mais recentes da matéria.'}>
              <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {!lessons ? <div className="p-3"><Spinner /></div> : !lessons.length ? <p className="p-3 text-[13px] text-muted">Nenhuma aula registrada nesta matéria.</p> : lessons.map((l) => (
                  <label key={l.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[13.5px] hover:bg-subtle"><input type="checkbox" checked={picked.includes(l.id)} onChange={() => toggle(l.id)} className="h-4 w-4 accent-[var(--primary)]" /><span className="min-w-0 flex-1 truncate">{l.title}</span><span className="text-[12px] text-muted">{l.studiedOn.split('-').reverse().join('/')}</span></label>
                ))}
              </div>
            </Field>
          )}
        </>
      )}

      <div className={cn('grid gap-4', !compact && 'sm:grid-cols-2')}>
        <Field label="Categoria"><Segmented<FcCategory> value={category} onChange={setCategory} options={[{ value: 'THEORY', label: CATEGORY_NAME.THEORY }, { value: 'VOCAB', label: CATEGORY_NAME.VOCAB }]} /></Field>
        <Field label="Quantidade de flashcards">
          <div className="flex flex-wrap gap-1.5">{GEN_COUNTS.map((n) => <button key={n} type="button" onClick={() => setCount(n)} className={cn('h-9 min-w-10 rounded-lg border px-3 text-[13.5px] font-medium', count === n ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:bg-subtle')}>{n}</button>)}</div>
        </Field>
      </div>

      <Field label="Tópicos que devem ser abordados (opcional)" hint={list.length ? `${list.length} tópico(s) — um por linha` : 'Um por linha. Ex.: “Diferenças entre células procariontes e eucariontes”'}>
        <Textarea value={topics} onChange={(e) => setTopics(e.target.value)} rows={compact ? 3 : 4} placeholder={'Função da membrana plasmática\nOrganelas e suas funções\nRelação entre DNA, RNA e proteínas'} />
      </Field>
      <Field label="Instruções personalizadas (opcional)">
        <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} placeholder="Ex.: Priorize diferenças entre conceitos e exemplos curtos." maxLength={4000} />
      </Field>

      <details className="rounded-lg border border-border p-3 text-[13.5px]">
        <summary className="cursor-pointer font-medium text-muted">Opções avançadas</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Salvar no baralho"><Select value={deckId} onChange={(e) => setDeckId(e.target.value)}><option value="">Nenhum</option>{decks?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
          <Field label="Modelo"><Select value={model} onChange={(e) => setModel(e.target.value as typeof model)}><option value="haiku">Haiku (rápido)</option><option value="sonnet">Sonnet (equilibrado)</option><option value="opus">Opus (mais cuidadoso)</option></Select></Field>
          <Field label="Esforço"><Select value={effort} onChange={(e) => setEffort(e.target.value)}>{['low', 'medium', 'high'].map((x) => <option key={x} value={x}>{{ low: 'Baixo', medium: 'Médio', high: 'Alto' }[x]}</option>)}</Select></Field>
        </div>
      </details>

      <Button variant="primary" size="lg" loading={busy} onClick={start} className="w-full sm:w-auto"><Sparkles className="h-4.5 w-4.5" /> Gerar {count} flashcards</Button>
    </div>
  );
}

/* ----------------------- Acompanhamento + prévia e aprovação ----------------------- */

const ACTIVE = ['PREPARING', 'GENERATING'];

export function GenerationView({ id, onClose }: { id: string; onClose: () => void }) {
  const confirm = useConfirm();
  const { data: gen, error, mutate } = useApi<Generation>(`/api/flashcards/generations/${id}`, { refreshInterval: (d) => (!d || ACTIVE.includes(d.status) ? 1200 : 0), revalidateOnFocus: false });
  const [cards, setCards] = React.useState<GenCard[]>([]);
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [editId, setEditId] = React.useState<string | null>(null);
  const [regen, setRegen] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [deckId, setDeckId] = React.useState('');
  const [tags, setTags] = React.useState<string[]>([]);
  const [result, setResult] = React.useState<{ saved: number; skipped: { front: string; reason: string }[] } | null>(null);
  const seeded = React.useRef(false);
  const dirty = React.useRef(false);
  const { data: decks } = useDecks();

  // Prévia progressiva: enquanto gera, mostra os cartões à medida que chegam; depois fica editável localmente.
  React.useEffect(() => {
    if (!gen) return;
    if (ACTIVE.includes(gen.status) || !seeded.current) { setCards(gen.cards); if (!ACTIVE.includes(gen.status)) { seeded.current = true; setDeckId(gen.deckId ?? ''); } }
  }, [gen]);

  // Guarda as edições no servidor (rascunho), sem criar cartões.
  React.useEffect(() => {
    if (!dirty.current || !gen || ACTIVE.includes(gen.status)) return;
    const t = setTimeout(() => { api(`/api/flashcards/generations/${id}`, { method: 'PUT', body: { cards } }).catch(() => undefined); }, 900);
    return () => clearTimeout(t);
  }, [cards, gen, id]);

  const edit = (cid: string, patch: Partial<GenCard>) => { dirty.current = true; setCards((cs) => cs.map((c) => (c.id === cid ? { ...c, ...patch } : c))); };
  const remove = (cid: string) => { dirty.current = true; setCards((cs) => cs.filter((c) => c.id !== cid)); setSel((s) => { const n = new Set(s); n.delete(cid); return n; }); };
  const toggle = (cid: string) => setSel((s) => { const n = new Set(s); if (n.has(cid)) n.delete(cid); else n.add(cid); return n; });

  const regenerate = async (c: GenCard) => {
    setRegen((s) => new Set(s).add(c.id));
    try {
      const nc = await api<GenCard>(`/api/flashcards/generations/${id}/regenerate`, { body: { cardId: c.id } });
      setCards((cs) => cs.map((x) => (x.id === c.id ? nc : x)));
      toast.success('Cartão regenerado.');
    } catch (e) { toast.error((e as Error).message); } finally { setRegen((s) => { const n = new Set(s); n.delete(c.id); return n; }); }
  };

  const cancel = async () => { try { await api(`/api/flashcards/generations/${id}/cancel`, { method: 'POST', body: {} }); await mutate(); } catch (e) { toast.error((e as Error).message); } };

  const discard = async () => {
    if (!(await confirm({ title: 'Descartar esta geração?', description: 'Nenhum dos cartões da prévia será salvo.', confirmLabel: 'Descartar', danger: true }))) return;
    try { await api(`/api/flashcards/generations/${id}`, { method: 'DELETE' }); toast.success('Geração descartada.'); onClose(); } catch (e) { toast.error((e as Error).message); }
  };

  const approve = async (which: GenCard[]) => {
    if (busy || !which.length) return;
    setBusy(true);
    try {
      const r = await api<{ saved: number; skipped: { front: string; reason: string }[] }>(`/api/flashcards/generations/${id}/approve`, { body: { cards: which, deckId: deckId || null, tags } });
      setResult(r);
      toast.success(`${r.saved} flashcard(s) salvo(s).`);
      void refreshAll();
      await mutate();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  if (error) return <Card className="p-5 text-danger">{error.message}</Card>;
  if (!gen) return <div className="flex justify-center py-16"><Spinner className="h-6 w-6" /></div>;

  const active = ACTIVE.includes(gen.status);
  const pct = Math.min(100, Math.round((cards.length / Math.max(1, gen.requested)) * 100));

  if (gen.status === 'SAVED') {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success"><CheckCheck className="h-7 w-7" /></span>
        <h2 className="mt-4 text-[20px] font-semibold">{gen.savedCount} flashcard(s) salvo(s)</h2>
        <p className="mt-1 text-[14px] text-muted">Já estão na sua coleção e entram na fila de revisão.</p>
        {!!result?.skipped.length && <div className="mt-4 rounded-lg bg-warn-soft p-3 text-left text-[13px]"><b>{result.skipped.length} ignorado(s):</b><ul className="mt-1 list-disc pl-5">{result.skipped.slice(0, 5).map((s) => <li key={s.front}>{s.front.slice(0, 60)} — {s.reason}</li>)}</ul></div>}
        <div className="mt-6 flex flex-wrap justify-center gap-2"><Link href="/flashcards?tab=cards"><Button variant="primary">Ver cartões</Button></Link><Link href="/flashcards/revisar"><Button variant="outline">Revisar agora</Button></Link></div>
      </Card>
    );
  }
  if (gen.status === 'DISCARDED') return <Card className="p-8 text-center text-muted">Geração descartada. <Button variant="ghost" onClick={onClose}>Voltar</Button></Card>;

  return (
    <div className="space-y-4">
      {/* Estado / progresso */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          {active ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : gen.status === 'READY' ? <Check className="h-5 w-5 text-success" /> : <AlertTriangle className="h-5 w-5 text-warn" />}
          <div className="min-w-0 flex-1">
            <div className="text-[14.5px] font-semibold">
              {gen.status === 'PREPARING' ? 'Preparando' : gen.status === 'GENERATING' ? 'Gerando com o Claude' : gen.status === 'READY' ? 'Prévia pronta — revise e aprove' : gen.status === 'CANCELLED' ? 'Geração cancelada' : 'A geração falhou'}
              <span className="ml-2 font-normal text-muted">{cards.length} de {gen.requested} cartões · {CATEGORY_NAME[gen.category]}</span>
            </div>
            {active && <div className="text-[12.5px] text-muted">{gen.phase ?? 'Aguardando…'} Você pode navegar pelo app: a geração continua em segundo plano.</div>}
            {gen.error && <div className="text-[13px] text-danger">{gen.error}</div>}
          </div>
          {active && <Button variant="outline" size="sm" onClick={cancel}><X className="h-4 w-4" /> Cancelar</Button>}
        </div>
        {active && <div className="mt-3 h-2 overflow-hidden rounded-full bg-subtle" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${Math.max(pct, 4)}%` }} /></div>}
      </Card>

      {!!gen.warnings.length && (
        <Card className="border-warn/40 bg-warn-soft/40 p-4 text-[13.5px]">
          <div className="mb-1 flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-warn" /> Avisos do Claude</div>
          <ul className="list-disc space-y-0.5 pl-5">{gen.warnings.map((w) => <li key={w.topic}><b>{w.topic}:</b> {w.reason}</li>)}</ul>
        </Card>
      )}

      {/* Cartões (progressivos durante a geração) */}
      <ul className="space-y-2.5">
        {cards.map((c, i) => {
          const editing = editId === c.id;
          const on = sel.has(c.id);
          return (
            <li key={c.id}>
              <Card className={cn('p-3.5 transition', on && 'border-primary ring-1 ring-primary/30', regen.has(c.id) && 'opacity-60')}>
                <div className="flex items-start gap-3">
                  {!active && <button type="button" onClick={() => toggle(c.id)} aria-pressed={on} aria-label={on ? 'Remover da aprovação' : 'Aprovar este cartão'} className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border', on ? 'border-primary bg-primary text-primary-fg' : 'border-border')}>{on ? <Check className="h-3.5 w-3.5" /> : <Square className="h-0 w-0" />}</button>}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted"><span className="font-semibold">#{i + 1}</span>{c.topic && <Badge>{c.topic}</Badge>}</div>
                    {editing ? (
                      <div className="space-y-2">
                        <Textarea value={c.front} onChange={(e) => edit(c.id, { front: e.target.value })} rows={2} aria-label="Frente" />
                        <Textarea value={c.back} onChange={(e) => edit(c.id, { back: e.target.value })} rows={3} aria-label="Verso" />
                        {gen.category === 'VOCAB' && <Textarea value={c.context ?? ''} onChange={(e) => edit(c.id, { context: e.target.value })} rows={2} placeholder="Frase contextualizada" aria-label="Frase contextualizada" />}
                        <Button size="sm" variant="outline" onClick={() => setEditId(null)}>Concluir edição</Button>
                      </div>
                    ) : (
                      <>
                        <div className="text-[15px] font-medium"><FcText text={c.front} /></div>
                        <div className="rounded-lg bg-subtle px-3 py-2 text-[14px]"><FcText text={c.back} />{c.context && <p className="mt-1 text-[13px] text-muted italic">“{c.context}”</p>}{c.example && <p className="mt-1 text-[13px] text-muted">Ex.: {c.example}</p>}{c.synonyms && <p className="mt-0.5 text-[12.5px] text-muted">Sinônimos: {c.synonyms}</p>}</div>
                      </>
                    )}
                  </div>
                  {!active && (
                    <div className="flex shrink-0 gap-0.5">
                      <Button size="icon" variant="ghost" aria-label="Editar cartão" onClick={() => setEditId(editing ? null : c.id)}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Regenerar este cartão" disabled={regen.has(c.id)} onClick={() => regenerate(c)}>{regen.has(c.id) ? <Spinner /> : <RefreshCw className="h-4 w-4" />}</Button>
                      <Button size="icon" variant="ghost" aria-label="Excluir da prévia" className="text-danger hover:bg-danger-soft" onClick={() => remove(c.id)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
        {active && !cards.length && <li className="py-6 text-center text-[13.5px] text-muted">Os primeiros cartões aparecem aqui assim que o Claude terminar o primeiro lote…</li>}
      </ul>

      {/* Ações finais: nada é salvo antes daqui */}
      {!active && (
        <Card className="sticky bottom-3 z-10 space-y-3 p-4 shadow-lg">
          {!!cards.length && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Salvar no baralho"><Select value={deckId} onChange={(e) => setDeckId(e.target.value)}><option value="">Nenhum</option>{decks?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <Field label="Etiquetas (opcional)"><TagInput value={tags} onChange={setTags} /></Field>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" loading={busy} disabled={!cards.length} onClick={() => approve(cards)}><CheckCheck className="h-4 w-4" /> Aprovar todos ({cards.length})</Button>
            <Button variant="outline" loading={busy} disabled={!sel.size} onClick={() => approve(cards.filter((c) => sel.has(c.id)))}>Aprovar selecionados ({sel.size})</Button>
            {!!cards.length && <Button variant="ghost" size="sm" onClick={() => setSel(sel.size === cards.length ? new Set() : new Set(cards.map((c) => c.id)))}>{sel.size === cards.length ? 'Limpar seleção' : 'Selecionar todos'}</Button>}
            <span className="flex-1" />
            <Button variant="ghost" className="text-danger" onClick={discard}><Trash2 className="h-4 w-4" /> Descartar geração</Button>
          </div>
          <p className="text-[12px] text-muted">Os cartões só são gravados quando você aprova. Edite, exclua ou regenere antes — as edições ficam guardadas como rascunho.</p>
        </Card>
      )}
    </div>
  );
}
