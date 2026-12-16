'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Layers } from 'lucide-react';
import { useApi } from '@/lib/api';
import { useSettings } from '@/lib/settings';
import type { VocabSummary } from '@/lib/vocab';

const SINCE_KEY = 'vocab-fab-since';
const readSince = () => { try { return Number(localStorage.getItem(SINCE_KEY)) || 0; } catch { return 0; } };
/** Reinicia a contagem do intervalo (ao revisar, ao zerar pendências, ao abrir pela 1ª vez). */
export const resetFabClock = () => { try { localStorage.setItem(SINCE_KEY, String(Date.now())); } catch { /* ignore */ } };

const hhmmNow = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * Botão flutuante de revisão. Vive no AppShell (layout), portanto não é recriado ao navegar.
 * - Só existe quando há cards pendentes, está ativado e (se configurado) já passou do horário preferido.
 * - Surge depois de `vocabFabMinutes` minutos desde a última revisão/abertura, e a cada
 *   intervalo repete uma única animação sutil (2 ondas) — nunca fica pulsando o tempo todo.
 */
export function VocabFab() {
  const pathname = usePathname();
  const { settings, loaded } = useSettings();
  const { data } = useApi<VocabSummary>('/api/vocab/summary', { refreshInterval: 60_000 });
  const pending = data?.pending ?? 0;
  const minutes = Math.max(1, Number(settings.vocabFabMinutes) || 15);
  const [visible, setVisible] = React.useState(false);
  const [pulse, setPulse] = React.useState(0);

  const onReview = pathname.startsWith('/flashcards/revisar');
  const enabled = loaded && settings.vocabFab === '1' && !onReview;

  // Visibilidade: reavaliada a cada 15 s (passagem do tempo, horário preferido, pendências).
  React.useEffect(() => {
    if (!enabled || !data) { setVisible(false); return; }
    if (!readSince()) resetFabClock();
    const tick = () => {
      if (pending === 0) { resetFabClock(); setVisible(false); return; }
      const afterTime = !settings.vocabPreferredTime || hhmmNow() >= settings.vocabPreferredTime;
      setVisible(afterTime && Date.now() - readSince() >= minutes * 60_000);
    };
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, [enabled, data, pending, minutes, settings.vocabPreferredTime]);

  // Chamada de atenção: uma vez ao surgir e então a cada intervalo configurado — nunca contínua.
  React.useEffect(() => {
    if (!visible) return;
    setPulse((n) => n + 1);
    const t = setInterval(() => setPulse((n) => n + 1), minutes * 60_000);
    return () => clearInterval(t);
  }, [visible, minutes]);

  if (!enabled || !visible || pending === 0) return null;
  const shown = pending > 99 ? '99+' : String(pending);
  return (
    <Link
      href="/flashcards/revisar?cat=VOCAB"
      onClick={resetFabClock}
      aria-label={`Revisar vocabulário: ${pending} ${pending === 1 ? 'card pendente' : 'cards pendentes'}`}
      title="Revisar vocabulário"
      className="fab-in fixed right-4 bottom-5 z-30 sm:right-6"
    >
      <span key={pulse} className="fab-attn relative flex h-12 items-center gap-2 rounded-full bg-primary pr-4 pl-3.5 text-[13.5px] font-semibold text-primary-fg shadow-lg shadow-primary/30 transition hover:opacity-95 active:scale-95">
        <Layers className="h-[18px] w-[18px]" />
        <span className="hidden sm:inline">Revisar</span>
        <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-bg bg-danger px-1 text-[11px] font-bold text-white tabular-nums">{shown}</span>
      </span>
    </Link>
  );
}
