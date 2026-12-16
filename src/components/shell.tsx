'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, Layers, BookMarked, CalendarDays, CalendarRange, ChartColumn, Check, GraduationCap, LayoutDashboard, Languages, Library, Menu, Moon, NotebookPen, Plus, RotateCw, Search, Settings as SettingsIcon, Sigma, Sun, X, FileText, CheckCheck, Trash2, ClipboardList, Sparkles, PenLine, Flame } from 'lucide-react';
import { SWRConfig } from 'swr';
import { Toaster } from 'sonner';
import { cn } from '@/lib/utils';
import { api, qsOf, refreshAll, useApi } from '@/lib/api';
import { applyTheme, useSettings } from '@/lib/settings';
import { ConfirmProvider, Badge, MenuItem, Popover, Spinner } from './ui';
import { VocabFab } from './vocab-fab';
import { AiChat } from './ai-chat';
import { toast } from 'sonner';
import { todayLocal } from '@/lib/dates';
import type { FcSummary } from '@/lib/flashcards';

const NAV = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/treino', label: 'Treino do dia', icon: Flame, badge: 'treino' as const },
  { href: '/questoes', label: 'Questões', icon: NotebookPen },
  { href: '/cronograma', label: 'Cronograma Semanal', icon: CalendarRange },
  { href: '/simulados', label: 'Simulados', icon: ClipboardList },
  { href: '/redacao', label: 'Redação', icon: PenLine },
  { href: '/formulas', label: 'Fórmulas e macetes', icon: Sigma },
  { href: '/revisoes', label: 'Revisões', icon: RotateCw, badge: 'reviews' as const },
  { href: '/flashcards', label: 'Flashcards', icon: Layers, badge: 'vocab' as const },
  { href: '/calendario', label: 'Calendário', icon: CalendarDays },
  { href: '/materias', label: 'Matérias e assuntos', icon: Library },
  { href: '/estatisticas', label: 'Estatísticas', icon: ChartColumn },
  { href: '/relatorio', label: 'Relatório semanal', icon: FileText },
  { href: '/configuracoes', label: 'Configurações', icon: SettingsIcon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  React.useEffect(() => setOpen(false), [pathname]);
  // Páginas de documento (PDF/impressão) não mostram o menu, o cabeçalho nem o botão flutuante.
  if (pathname.endsWith('/imprimir')) return <SWRConfig value={{ dedupingInterval: 1500, errorRetryCount: 2 }}>{children}</SWRConfig>;
  return (
    <SWRConfig value={{ dedupingInterval: 1500, errorRetryCount: 2 }}>
      <ConfirmProvider>
        <ThemeSync />
        <div className="flex min-h-screen">
          {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
          <Sidebar open={open} onClose={() => setOpen(false)} />
          <div className="flex min-w-0 flex-1 flex-col lg:pl-[248px]">
            <Header onMenu={() => setOpen(true)} />
            <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
          </div>
        </div>
        <VocabFab />
        <AiChat />
        <AutoSimulado />
        <Toaster position="bottom-right" offset={{ bottom: 84, right: 24 }} mobileOffset={{ bottom: 84, right: 16 }} richColors closeButton toastOptions={{ style: { fontFamily: 'inherit' } }} />
      </ConfirmProvider>
    </SWRConfig>
  );
}

/** Ao abrir o app, gera sozinho o simulado da semana que terminou (uma checagem por dia por aba; o servidor é idempotente). */
function AutoSimulado() {
  const router = useRouter();
  React.useEffect(() => {
    const today = todayLocal();
    try { if (sessionStorage.getItem('auto-simulado') === today) return; sessionStorage.setItem('auto-simulado', today); } catch { /* ignore */ }
    api<{ started: boolean; id?: string }>('/api/simulados/auto', { method: 'POST', body: {} })
      .then((r) => { if (r.started && r.id) toast('Gerando o simulado da semana passada…', { description: 'Leva alguns minutos. Você pode continuar usando o app.', action: { label: 'Acompanhar', onClick: () => router.push(`/simulados/${r.id}`) } }); })
      .catch(() => undefined);
  }, [router]);
  React.useEffect(() => {
    const today = todayLocal();
    try { if (sessionStorage.getItem('auto-report') === today) return; sessionStorage.setItem('auto-report', today); } catch { /* ignore */ }
    api<{ started: boolean }>('/api/reports/auto', { method: 'POST', body: {} }).then((r) => { if (r.started) toast('Relatório da semana passada pronto.', { action: { label: 'Abrir', onClick: () => router.push('/relatorio') } }); }).catch(() => undefined);
  }, [router]);
  return null;
}

function ThemeSync() {
  const { settings, loaded } = useSettings();
  React.useEffect(() => {
    if (!loaded) return;
    applyTheme(settings.theme);
    document.documentElement.dataset.density = settings.density;
    document.documentElement.dataset.motion = settings.vocabMotion;
    if (settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const h = () => applyTheme('system');
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [loaded, settings.theme, settings.density, settings.vocabMotion]);
  return null;
}

function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { data: stats } = useApi<{ cards: { reviewsDueToday: number; reviewsOverdue: number } }>('/api/stats');
  const { data: vocab } = useApi<FcSummary>('/api/flashcards/summary', { refreshInterval: 60000 });
  const { data: treino } = useApi<{ total: number }>('/api/treino', { refreshInterval: 120000 });
  const badges = { treino: treino?.total ?? 0, reviews: (stats?.cards.reviewsDueToday ?? 0) + (stats?.cards.reviewsOverdue ?? 0), vocab: vocab?.pending ?? 0 };
  return (
    <aside className={cn('fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-border bg-card transition-transform lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
      <div className="flex h-14 items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-fg"><GraduationCap className="h-4.5 w-4.5" /></span>
          Central de Estudos
        </Link>
        <button className="rounded-md p-1 text-muted hover:bg-subtle lg:hidden" onClick={onClose} aria-label="Fechar menu"><X className="h-4 w-4" /></button>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2" aria-label="Navegação principal">
        {NAV.map((n) => {
          const active = n.href === '/' ? pathname === '/' : pathname.startsWith(n.href) || (n.href === '/revisoes' && pathname.startsWith('/aulas'));
          return (
            <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition', active ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-subtle hover:text-fg')}>
              <n.icon className="h-[17px] w-[17px]" />
              <span className="flex-1">{n.label}</span>
              {'badge' in n && n.badge && badges[n.badge] > 0 && <span className="rounded-full bg-primary px-1.5 py-px text-[11px] font-semibold text-primary-fg tabular-nums">{badges[n.badge]}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border p-3 text-[12px] text-muted">
        <div className="flex items-center gap-1.5"><BookMarked className="h-3.5 w-3.5" /> Seus dados ficam salvos neste computador.</div>
      </div>
    </aside>
  );
}

function Header({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button className="rounded-md p-1.5 text-muted hover:bg-subtle lg:hidden" onClick={onMenu} aria-label="Abrir menu"><Menu className="h-5 w-5" /></button>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1.5">
        <button onClick={() => window.dispatchEvent(new Event('ai-chat:toggle'))} aria-label="Conversar com o Claude (Ctrl J)" title="Conversar com o Claude (Ctrl J)" className="flex h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[13px] font-medium text-primary hover:bg-primary-soft"><Sparkles className="h-4 w-4" /><span className="hidden sm:inline">Claude</span></button>
        <QuickCreate />
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  );
}

function QuickCreate() {
  const router = useRouter();
  return (
    <Popover align="right" trigger={({ toggle }) => <button onClick={toggle} className="flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-fg shadow-sm hover:opacity-90"><Plus className="h-4 w-4" /><span className="hidden sm:inline">Novo</span></button>}>
      {(close) => (
        <>
          <MenuItem icon={NotebookPen} onClick={() => { close(); router.push('/questoes/nova'); }}>Nova questão</MenuItem>
          <MenuItem icon={RotateCw} onClick={() => { close(); router.push('/aulas/nova'); }}>Registrar aula</MenuItem>
          <MenuItem icon={Sigma} onClick={() => { close(); router.push('/formulas?novo=1'); }}>Nova fórmula ou macete</MenuItem>
          <MenuItem icon={Languages} onClick={() => { close(); router.push('/flashcards?novo=vocab'); }}>Nova palavra de vocabulário</MenuItem>
          <MenuItem icon={Layers} onClick={() => { close(); router.push('/flashcards?novo=teoria'); }}>Novo flashcard</MenuItem>
        </>
      )}
    </Popover>
  );
}

type Hit = { type: string; id: string; title: string; subtitle: string; snippet: string; href: string; color?: string };
const CATS = [
  { v: '', l: 'Tudo' }, { v: 'questoes', l: 'Questões' }, { v: 'formulas', l: 'Fórmulas e macetes' }, { v: 'aulas', l: 'Aulas e resumos' }, { v: 'assuntos', l: 'Assuntos' }, { v: 'resolucoes', l: 'Anotações' },
];

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = React.useState('');
  const [dq, setDq] = React.useState('');
  const [cat, setCat] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  React.useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); setOpen(true); }
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, []);
  const active = dq.trim().length >= 2;
  const { data, isLoading } = useApi<Hit[]>(active ? `/api/search${qsOf({ q: dq.trim(), cats: cat })}` : null);
  const groups = React.useMemo(() => {
    const m = new Map<string, Hit[]>();
    for (const h of data ?? []) m.set(h.type, [...(m.get(h.type) ?? []), h]);
    return [...m.entries()];
  }, [data]);
  const names: Record<string, string> = { questoes: 'Questões', formulas: 'Fórmulas', macetes: 'Macetes', aulas: 'Aulas e resumos', assuntos: 'Assuntos e matérias', resolucoes: 'Resoluções e anotações' };
  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
      <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Buscar questões, fórmulas, aulas…" aria-label="Busca global" className="h-9 w-full rounded-lg border border-border bg-card pr-14 pl-9 text-[13.5px] placeholder:text-muted/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20" />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-border px-1.5 text-[11px] text-muted sm:block">Ctrl K</kbd>
      {open && (q.trim().length > 0) && (
        <div className="anim-pop absolute top-11 right-0 left-0 z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-card p-2 shadow-2xl">
          <div className="mb-2 flex flex-wrap gap-1">
            {CATS.map((c) => <button key={c.v} onClick={() => setCat(c.v)} className={cn('rounded-md px-2 py-1 text-[12px] font-medium', cat === c.v ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-subtle')}>{c.l}</button>)}
          </div>
          {!active ? <p className="px-2 py-3 text-[13px] text-muted">Digite ao menos 2 caracteres.</p>
            : isLoading && !data ? <div className="flex items-center gap-2 px-2 py-4 text-[13px] text-muted"><Spinner /> Buscando…</div>
            : groups.length === 0 ? <p className="px-2 py-4 text-[13px] text-muted">Nada encontrado para “{dq}”.</p>
            : groups.map(([type, hits]) => (
              <div key={type} className="mb-1">
                <div className="px-2 py-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{names[type] ?? type}</div>
                {hits.slice(0, 8).map((h) => (
                  <button key={type + h.id} onClick={() => { setOpen(false); setQ(''); router.push(h.href); }} className="flex w-full flex-col rounded-lg px-2 py-1.5 text-left hover:bg-subtle">
                    <span className="flex items-center gap-2 text-[13.5px] font-medium">{h.color && <span className="h-2 w-2 rounded-full" style={{ background: h.color }} />}{h.title}</span>
                    <span className="text-[12px] text-muted">{h.subtitle}{h.snippet ? ` — ${h.snippet}` : ''}</span>
                  </button>
                ))}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

type Notif = { id: string; type: string; title: string; body: string; href: string | null; read: boolean; createdAt: string };

function Notifications() {
  const router = useRouter();
  const { data, mutate } = useApi<{ items: Notif[]; unread: number }>('/api/notifications', { refreshInterval: 60000 });
  const act = async (body: object) => mutate(await api('/api/notifications', { body }), { revalidate: false });
  return (
    <Popover align="right" className="w-[340px]" trigger={({ toggle }) => (
      <button onClick={toggle} aria-label="Notificações" className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-fg">
        <Bell className="h-[18px] w-[18px]" />
        {!!data?.unread && <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{data.unread}</span>}
      </button>
    )}>
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-[13px] font-semibold">Notificações</span>
            <div className="flex gap-1">
              <button onClick={() => act({ all: true })} className="rounded p-1 text-muted hover:bg-subtle" title="Marcar todas como lidas"><CheckCheck className="h-4 w-4" /></button>
              <button onClick={async () => mutate(await api('/api/notifications', { method: 'DELETE' }), { revalidate: false })} className="rounded p-1 text-muted hover:bg-subtle" title="Limpar lidas"><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="max-h-[380px] overflow-y-auto">
            {!data?.items.length ? <p className="px-3 py-6 text-center text-[13px] text-muted">Nenhuma notificação por enquanto.</p> : data.items.map((n) => (
              <div key={n.id} className={cn('group flex gap-2 rounded-lg px-2.5 py-2 hover:bg-subtle', !n.read && 'bg-primary-soft/50')}>
                <button className="min-w-0 flex-1 text-left" onClick={() => { void act({ ids: [n.id] }); close(); if (n.href) router.push(n.href); }}>
                  <div className="flex items-center gap-1.5 text-[13px] font-medium">{!n.read && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}{n.title}</div>
                  {n.body && <div className="mt-0.5 truncate text-[12px] text-muted">{n.body}</div>}
                  <div className="mt-0.5 text-[11px] text-muted">{new Date(n.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</div>
                </button>
                {!n.read && <button onClick={() => act({ ids: [n.id] })} className="self-start rounded p-1 text-muted opacity-0 group-hover:opacity-100 hover:bg-card" title="Marcar como lida"><Check className="h-3.5 w-3.5" /></button>}
              </div>
            ))}
          </div>
        </div>
      )}
    </Popover>
  );
}

function ProfileMenu() {
  const router = useRouter();
  const { settings, update } = useSettings();
  const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return (
    <Popover align="right" trigger={({ toggle }) => <button onClick={toggle} aria-label="Perfil" className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary">E</button>}>
      {(close) => (
        <div className="w-[220px]">
          <div className="px-2.5 py-2"><div className="text-[13.5px] font-semibold">Estudante</div><div className="text-[12px] text-muted">Perfil local</div></div>
          <hr className="my-1" />
          <MenuItem icon={dark ? Sun : Moon} onClick={async () => { const t = dark ? 'light' : 'dark'; applyTheme2(t); await update({ theme: t }); close(); }}>{dark ? 'Tema claro' : 'Tema escuro'}</MenuItem>
          <MenuItem icon={SettingsIcon} onClick={() => { close(); router.push('/configuracoes'); }}>Configurações</MenuItem>
          <MenuItem icon={FileText} onClick={() => { close(); window.location.href = '/api/backup/export'; }}>Baixar backup</MenuItem>
          <span className="hidden">{settings.theme}</span>
        </div>
      )}
    </Popover>
  );
}

function applyTheme2(t: 'light' | 'dark') { applyTheme(t); }
export { refreshAll, Badge };
