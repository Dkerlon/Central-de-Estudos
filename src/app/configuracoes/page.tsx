'use client';
import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Archive, Database, Languages, Download, FlaskConical, Palette, Plus, RotateCcw, Tags, Timer, Trash2, Upload, CalendarDays, Sparkles, Target } from 'lucide-react';
import { api, refreshAll, useApi } from '@/lib/api';
import { SUBJECT_COLORS } from '@/lib/constants';
import { applyTheme, useSettings, type Settings } from '@/lib/settings';
import type { TagLite } from '@/lib/types';
import { cn } from '@/lib/utils';
import { FAB_MINUTES, SESSION_SIZES } from '@/lib/vocab';
import { ClaudeCliCheck } from '@/components/claude-check';
import { Button, Card, Field, Input, PageHeader, Segmented, Select, Switch, useConfirm } from '@/components/ui';

export default function SettingsPage() {
  const { settings, update } = useSettings();
  const set = async (p: Partial<Settings>) => { if (p.theme) applyTheme(p.theme); try { await update(p); } catch (e) { toast.error((e as Error).message); } };

  return (
    <>
      <PageHeader title="Configurações" subtitle="Preferências são salvas no banco de dados e valem em qualquer navegador." />
      <div className="max-w-3xl space-y-5">
        <Section icon={Palette} title="Aparência">
          <Row label="Tema"><Segmented value={settings.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Escuro' }, { value: 'system', label: 'Sistema' }]} /></Row>
          <Row label="Densidade da interface"><Segmented value={settings.density} onChange={(v) => set({ density: v })} options={[{ value: 'comfortable', label: 'Confortável' }, { value: 'compact', label: 'Compacta' }]} /></Row>
          <Row label="Visualização padrão das questões"><Segmented value={settings.defaultQuestionView} onChange={(v) => set({ defaultQuestionView: v })} options={[{ value: 'list', label: 'Lista' }, { value: 'cards', label: 'Cards' }]} /></Row>
          <Row label="Formato de data"><span className="text-[13.5px] text-muted">Brasileiro (dd/mm/aaaa) — fixo</span></Row>
        </Section>

        <Section icon={CalendarDays} title="Calendário">
          <Row label="Visualização padrão"><Segmented value={settings.calendarView} onChange={(v) => set({ calendarView: v })} options={[{ value: 'month', label: 'Mês' }, { value: 'week', label: 'Semana' }, { value: 'agenda', label: 'Agenda' }]} /></Row>
          <Row label="A semana começa em"><Segmented value={settings.weekStart} onChange={(v) => set({ weekStart: v })} options={[{ value: '0', label: 'Domingo' }, { value: '1', label: 'Segunda' }]} /></Row>
          <Row label="Mostrar revisões concluídas"><Switch checked={settings.calendarShowDone === '1'} onChange={(v) => set({ calendarShowDone: v ? '1' : '0' })} /></Row>
        </Section>

        <Section icon={Timer} title="Cronômetro e resolução">
          <Row label="Iniciar o cronômetro ao abrir uma tentativa nova"><Switch checked={settings.timerAutoStart === '1'} onChange={(v) => set({ timerAutoStart: v ? '1' : '0' })} /></Row>
          <Row label="Sugerir “demorei demais” após (min)"><Input type="number" min={1} max={180} value={settings.timerSlowMinutes} onChange={(e) => set({ timerSlowMinutes: e.target.value })} className="w-24" /></Row>
          <Row label="Salvamento automático a cada (s)"><Select value={settings.autosaveSeconds} onChange={(e) => set({ autosaveSeconds: e.target.value })} className="w-24">{['1', '2', '3', '5', '10'].map((n) => <option key={n} value={n}>{n} s</option>)}</Select></Row>
          <p className="text-[12px] text-muted">O tempo fica salvo no servidor: recarregar a página não perde nada. Se o navegador for fechado com o cronômetro rodando, ele pausa automaticamente no último sinal recebido.</p>
        </Section>

        <Section icon={Languages} title="Flashcards e vocabulário">
          <Row label="Máximo de cartões por sessão"><Select value={settings.vocabMaxPerSession} onChange={(e) => set({ vocabMaxPerSession: e.target.value })} className="w-28">{[...new Set([...SESSION_SIZES, Number(settings.vocabMaxPerSession) || 20])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} cartões</option>)}</Select></Row>
          <Row label="Horário preferencial para revisar">
            <div className="flex items-center gap-2"><Input type="time" value={settings.vocabPreferredTime} onChange={(e) => set({ vocabPreferredTime: e.target.value })} className="w-32" aria-label="Horário preferencial" />{settings.vocabPreferredTime && <Button size="sm" variant="ghost" onClick={() => set({ vocabPreferredTime: '' })}>Limpar</Button>}</div>
          </Row>
          <Row label="Botão flutuante de revisão de vocabulário"><Switch checked={settings.vocabFab === '1'} onChange={(v) => set({ vocabFab: v ? '1' : '0' })} /></Row>
          <Row label="Aparecer e chamar atenção a cada"><Select value={settings.vocabFabMinutes} disabled={settings.vocabFab !== '1'} onChange={(e) => set({ vocabFabMinutes: e.target.value })} className="w-28">{[...new Set([...FAB_MINUTES, Number(settings.vocabFabMinutes) || 15])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n >= 60 ? `${n / 60} h` : `${n} min`}</option>)}</Select></Row>
          <Row label="Animações"><Segmented value={settings.vocabMotion} onChange={(v) => set({ vocabMotion: v })} options={[{ value: 'normal', label: 'Normais' }, { value: 'reduced', label: 'Reduzidas' }, { value: 'off', label: 'Desativadas' }]} /></Row>
          <p className="text-[12px] text-muted">O botão só aparece quando há cards pendentes e, se houver horário preferencial, depois dele. As animações reduzidas trocam a pulsação por um surgimento suave; o sistema operacional com “reduzir movimento” também é respeitado.</p>
        </Section>

        <ClaudeCliSection />

        <Section icon={Sparkles} title="Claude (simulados e chat)">
          <Row label="Gerar o simulado da semana automaticamente"><Switch checked={settings.aiAutoSimulado === '1'} onChange={(v) => set({ aiAutoSimulado: v ? '1' : '0' })} /></Row>
          <p className="text-[12px] text-muted">Ao abrir o app depois que a semana (domingo a sábado) termina, o Claude instalado neste computador monta um simulado no estilo ENEM com as aulas que você registrou. Usa a sua assinatura do Claude; nenhuma chave de API é necessária. O chat abre pelo botão “Claude” no topo ou com Ctrl J.</p>
          <Row label="Simulados"><Link href="/simulados"><Button variant="outline" size="sm">Abrir simulados</Button></Link></Row>
        </Section>

        <Section icon={Target} title="ENEM 2027 e metas semanais">
          <Row label="Data da prova (1º dia)"><Input type="date" value={settings.enemDate} onChange={(e) => e.target.value && set({ enemDate: e.target.value })} className="w-40" aria-label="Data do ENEM" /></Row>
          <p className="text-[12px] text-muted">Data estimada: ajuste quando o INEP divulgar o calendário oficial. Alimenta a contagem regressiva do dashboard.</p>
          <Row label="Questões por semana"><Input type="number" min={0} max={1000} value={settings.goalQuestionsWeek} onChange={(e) => set({ goalQuestionsWeek: e.target.value })} className="w-24" /></Row>
          <Row label="Redações por semana"><Input type="number" min={0} max={30} value={settings.goalEssaysWeek} onChange={(e) => set({ goalEssaysWeek: e.target.value })} className="w-24" /></Row>
          <Row label="Aulas por semana"><Input type="number" min={0} max={100} value={settings.goalLessonsWeek} onChange={(e) => set({ goalLessonsWeek: e.target.value })} className="w-24" /></Row>
          <Row label="Gerar o relatório semanal automaticamente"><Switch checked={settings.autoWeeklyReport === '1'} onChange={(v) => set({ autoWeeklyReport: v ? '1' : '0' })} /></Row>
        </Section>

        <Section icon={Archive} title="Matérias e etiquetas">
          <Row label="Matérias, assuntos e subassuntos"><Link href="/materias"><Button variant="outline" size="sm">Gerenciar matérias</Button></Link></Row>
          <TagManager />
        </Section>

        <DataSection />
        <DemoSection />
        <TrashSection />
      </div>
    </>
  );
}

function Section({ icon: Icon, title, children, id }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode; id?: string }) {
  return <Card id={id} className="scroll-mt-20 p-5"><h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold"><Icon className="h-4 w-4 text-primary" />{title}</h2><div className="space-y-3">{children}</div></Card>;
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-[13.5px]">{label}</span>{children}</div>;
}

function ClaudeCliSection() {
  return (
    <Section id="claude" icon={Sparkles} title="Claude CLI (geração de flashcards)">
      <ClaudeCliCheck />
    </Section>
  );
}

function TagManager() {
  const confirm = useConfirm();
  const { data, mutate } = useApi<(TagLite & { _count: { questions: number; formulas: number; lessons: number } })[]>('/api/tags');
  const [name, setName] = React.useState('');
  const add = async () => { if (!name.trim()) return; try { await api('/api/tags', { body: { name: name.trim() } }); setName(''); await mutate(); } catch (e) { toast.error((e as Error).message); } };
  const patch = async (t: TagLite, p: Partial<TagLite>) => { try { await api(`/api/tags/${t.id}`, { method: 'PATCH', body: { name: t.name, color: t.color, ...p } }); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); await mutate(); } };
  const remove = async (t: TagLite) => { if (!(await confirm({ title: `Excluir a etiqueta “${t.name}”?`, description: 'Ela será removida de todos os itens, que continuam existindo.', confirmLabel: 'Excluir', danger: true }))) return; try { await api(`/api/tags/${t.id}`, { method: 'DELETE' }); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); } };
  return (
    <div className="border-t border-border pt-3">
      <div className="mb-2 flex items-center gap-2 text-[13.5px] font-medium"><Tags className="h-4 w-4 text-muted" /> Etiquetas</div>
      <div className="mb-3 flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Nova etiqueta" className="max-w-xs" /><Button onClick={add}><Plus className="h-4 w-4" /> Adicionar</Button></div>
      {!data?.length ? <p className="text-[13px] text-muted">Nenhuma etiqueta. Elas também são criadas ao digitar em questões, fórmulas e aulas.</p> : (
        <ul className="space-y-1.5">{data.map((t) => (
          <li key={t.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5">
            <input type="color" value={t.color} onChange={(e) => patch(t, { color: e.target.value })} aria-label={`Cor de ${t.name}`} className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0" />
            <input defaultValue={t.name} onBlur={(e) => e.target.value.trim() && e.target.value !== t.name && patch(t, { name: e.target.value.trim() })} aria-label="Nome da etiqueta" className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none" />
            <span className="text-[12px] text-muted">{t._count.questions + t._count.formulas + t._count.lessons} uso(s)</span>
            <button onClick={() => remove(t)} aria-label={`Excluir ${t.name}`} className="rounded p-1 text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}</ul>
      )}
      <span className="hidden">{SUBJECT_COLORS.length}</span>
    </div>
  );
}

function DataSection() {
  const confirm = useConfirm();
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const restore = async (file: File) => {
    let json: unknown;
    try { json = JSON.parse(await file.text()); } catch { toast.error('O arquivo não é um JSON válido.'); return; }
    if (!(await confirm({ title: 'Restaurar backup?', description: `Todos os dados atuais serão SUBSTITUÍDOS pelo conteúdo de “${file.name}”. Recomenda-se baixar um backup do estado atual antes. Esta ação não pode ser desfeita.`, confirmLabel: 'Substituir e restaurar', danger: true }))) return;
    setBusy(true);
    try {
      const r = await api<{ counts: Record<string, number> }>('/api/backup/restore', { body: json });
      toast.success(`Backup restaurado: ${r.counts.questions ?? 0} questões, ${r.counts.lessons ?? 0} aulas, ${r.counts.reviews ?? 0} revisões.`);
      await refreshAll();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  return (
    <Section icon={Database} title="Exportação, backup e restauração">
      <p className="text-[13px] text-muted">O backup JSON inclui todos os registros, relacionamentos, histórico de tentativas, revisões, preferências e as imagens anexadas. Guarde-o em local seguro.</p>
      <div className="flex flex-wrap gap-2">
        <a href="/api/backup/export" download><Button variant="primary"><Download className="h-4 w-4" /> Baixar backup completo (JSON)</Button></a>
        <Button variant="outline" loading={busy} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Restaurar de um backup…</Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
      </div>
      <div className="border-t border-border pt-3">
        <div className="mb-2 text-[13.5px] font-medium">Exportar tabelas (CSV)</div>
        <div className="flex flex-wrap gap-2">{[['questoes', 'Questões'], ['tentativas', 'Tentativas'], ['formulas', 'Fórmulas'], ['aulas', 'Aulas'], ['revisoes', 'Revisões']].map(([k, l]) => <a key={k} href={`/api/export/${k}`} download><Button size="sm" variant="outline"><Download className="h-3.5 w-3.5" /> {l}</Button></a>)}</div>
      </div>
    </Section>
  );
}

function DemoSection() {
  const confirm = useConfirm();
  const { data, mutate } = useApi<{ loaded: boolean; questions: number; formulas: number; lessons: number }>('/api/demo');
  const [busy, setBusy] = React.useState(false);
  const load = async () => { setBusy(true); try { await api('/api/demo', { method: 'POST', body: {} }); toast.success('Dados de demonstração carregados.'); await mutate(); await refreshAll(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const remove = async () => {
    if (!(await confirm({ title: 'Remover dados de demonstração?', description: 'Apaga somente a questão, a fórmula e as aulas de exemplo (e suas tentativas e revisões). Seus próprios dados não são tocados.', confirmLabel: 'Remover demonstração', danger: true }))) return;
    setBusy(true); try { await api('/api/demo', { method: 'DELETE' }); toast.success('Dados de demonstração removidos.'); await mutate(); await refreshAll(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Section icon={FlaskConical} title="Dados de demonstração">
      <p className="text-[13px] text-muted">Carrega a questão de conjuntos numéricos (√8 + √11), o macete de aproximação de raízes, duas tentativas e duas aulas com revisões D1/D7/D30 para você testar tudo. São marcados como “demo” e removidos com um clique.</p>
      <div className="flex items-center gap-3">
        {data?.loaded ? <Button variant="outline" loading={busy} onClick={remove}><Trash2 className="h-4 w-4" /> Remover demonstração</Button> : <Button variant="outline" loading={busy} onClick={load}><FlaskConical className="h-4 w-4" /> Carregar demonstração</Button>}
        {data?.loaded && <span className="text-[12.5px] text-muted">{data.questions} questão, {data.formulas} fórmula, {data.lessons} aulas carregadas</span>}
      </div>
    </Section>
  );
}

function TrashSection() {
  const confirm = useConfirm();
  const { data, mutate } = useApi<{ type: string; id: string; title: string; deletedAt: string }[]>('/api/trash');
  const names: Record<string, string> = { question: 'Questão', formula: 'Fórmula', lesson: 'Aula' };
  const act = async (x: { type: string; id: string; title: string }, action: 'restore' | 'purge') => {
    if (action === 'purge' && !(await confirm({ title: 'Excluir definitivamente?', description: `“${x.title}” e todo o seu histórico serão apagados para sempre.`, confirmLabel: 'Excluir definitivamente', danger: true }))) return;
    try { await api('/api/trash', { body: { type: x.type, id: x.id, action } }); toast.success(action === 'restore' ? 'Item restaurado.' : 'Item excluído definitivamente.'); await mutate(); void refreshAll(); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Section icon={Trash2} title="Lixeira">
      {!data?.length ? <p className="text-[13px] text-muted">A lixeira está vazia. Questões, fórmulas e aulas excluídas ficam aqui até serem apagadas definitivamente.</p> : (
        <ul className="space-y-1.5">{data.map((x) => (
          <li key={x.type + x.id} className={cn('flex items-center gap-2 rounded-lg border border-border px-3 py-2')}>
            <span className="rounded bg-subtle px-1.5 py-0.5 text-[11.5px] text-muted">{names[x.type]}</span>
            <span className="min-w-0 flex-1 truncate text-[13.5px]">{x.title}</span>
            <span className="text-[12px] text-muted">{new Date(x.deletedAt).toLocaleDateString('pt-BR')}</span>
            <Button size="sm" variant="outline" onClick={() => act(x, 'restore')}><RotateCcw className="h-3.5 w-3.5" /> Restaurar</Button>
            <Button size="sm" variant="ghost" className="text-danger" onClick={() => act(x, 'purge')}>Excluir</Button>
          </li>
        ))}</ul>
      )}
      <Field className="hidden"><span /></Field>
    </Section>
  );
}
