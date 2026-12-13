'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { api, refreshAll } from '@/lib/api';
import type { VocabCard } from '@/lib/vocab';
import { Button, Dialog, Field, Input, Textarea } from './ui';

const EMPTY = { front: '', meaning: '', example: '', synonyms: '', antonyms: '', notes: '' };

/** Cadastro/edição rápida: só frente e significado são obrigatórios; o restante é opcional. */
export function VocabDialog({ open, editing, onClose, onSaved }: { open: boolean; editing: VocabCard | null; onClose: () => void; onSaved?: () => void }) {
  const [f, setF] = React.useState(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  const frontRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const v = editing ? { front: editing.front, meaning: editing.meaning, example: editing.example, synonyms: editing.synonyms, antonyms: editing.antonyms, notes: editing.notes } : EMPTY;
    setF(v);
    setErr(null);
    setMore(!!(v.example || v.synonyms || v.antonyms || v.notes));
    const t = setTimeout(() => frontRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [open, editing]);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = async (another: boolean) => {
    if (busy) return;
    if (!f.front.trim()) { setErr('Informe a palavra ou expressão.'); frontRef.current?.focus(); return; }
    if (!f.meaning.trim()) { setErr('Informe o significado.'); return; }
    setBusy(true);
    setErr(null);
    try {
      if (editing) await api(`/api/vocab/cards/${editing.id}`, { method: 'PUT', body: f });
      else await api('/api/vocab/cards', { body: f });
      toast.success(editing ? 'Card atualizado.' : 'Card criado.');
      void refreshAll();
      onSaved?.();
      if (another && !editing) { setF(EMPTY); setErr(null); frontRef.current?.focus(); } else onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(!editing && e.shiftKey); }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={editing ? 'Editar card' : 'Novo card de vocabulário'}
      description={editing ? 'O histórico de revisões e o agendamento são mantidos.' : 'Só a palavra e o significado são obrigatórios. Ctrl+Enter salva.'}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        {!editing && <Button variant="outline" loading={busy} onClick={() => save(true)}>Salvar e adicionar outro</Button>}
        <Button variant="primary" loading={busy} onClick={() => save(false)}>{editing ? 'Salvar' : 'Salvar card'}</Button>
      </>}
    >
      <div className="space-y-4" onKeyDown={onKey}>
        <Field label="Frente — palavra ou expressão" required>
          <Input ref={frontRef} value={f.front} onChange={set('front')} placeholder="Ex.: Subverter" maxLength={200} className="h-11 text-[16px] font-medium" />
        </Field>
        <Field label="Verso — significado" required>
          <Textarea value={f.meaning} onChange={set('meaning')} rows={3} placeholder="Ex.: Transtornar, destruir ou inverter uma ordem estabelecida." />
        </Field>
        {!more ? (
          <button type="button" onClick={() => setMore(true)} className="text-[13px] font-medium text-primary hover:underline">+ Exemplo, sinônimos, antônimos e observações (opcional)</button>
        ) : (
          <div className="space-y-4 rounded-xl border border-border bg-subtle/50 p-4">
            <Field label="Exemplo de uso (opcional)"><Textarea value={f.example} onChange={set('example')} rows={2} placeholder="Ex.: O movimento buscava subverter a lógica do mercado." /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sinônimos (opcional)"><Input value={f.synonyms} onChange={set('synonyms')} placeholder="Ex.: transtornar, derrubar" /></Field>
              <Field label="Antônimos (opcional)"><Input value={f.antonyms} onChange={set('antonyms')} placeholder="Ex.: preservar, manter" /></Field>
            </div>
            <Field label="Observações pessoais (opcional)"><Textarea value={f.notes} onChange={set('notes')} rows={2} placeholder="Ex.: Apareceu na redação do ENEM 2019." /></Field>
          </div>
        )}
        {err && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</p>}
      </div>
    </Dialog>
  );
}
