'use client';
// Peças comuns dos documentos para PDF: barra de ações (some na impressão), tema claro forçado e impressão automática.
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';
import { formatBR, todayLocal } from '@/lib/dates';
import { Button } from './ui';

export function PrintPage({ backHref, backLabel, ready, auto, options, children, fileTitle }: {
  backHref: string; backLabel: string; ready: boolean; auto: boolean; options?: React.ReactNode; children: React.ReactNode; fileTitle: string;
}) {
  // O documento é sempre em fundo branco, mesmo com o app no tema escuro.
  React.useEffect(() => {
    const root = document.documentElement;
    const was = root.classList.contains('dark');
    root.classList.remove('dark');
    const prev = document.title;
    document.title = fileTitle; // vira o nome sugerido do arquivo ao salvar como PDF
    return () => { document.title = prev; if (was) root.classList.add('dark'); };
  }, [fileTitle]);

  const printed = React.useRef(false);
  React.useEffect(() => {
    if (!auto || !ready || printed.current) return;
    printed.current = true;
    const t = setTimeout(() => window.print(), 1100); // dá tempo de fórmulas e fontes renderizarem
    return () => clearTimeout(t);
  }, [auto, ready]);

  return (
    <div className="pdf-page-bg">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <Link href={backHref} className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-3.5 w-3.5" /> {backLabel}</Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {options}
          <Button variant="primary" onClick={() => window.print()} disabled={!ready}><Printer className="h-4 w-4" /> Salvar como PDF</Button>
        </div>
        <p className="w-full text-[12px] text-muted">Na janela que abrir, escolha <b>Salvar como PDF</b> como destino e deixe as margens em &quot;Padrão&quot;.</p>
      </div>
      <div className="pdf-sheet">{children}</div>
    </div>
  );
}

export function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px]">
      <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {children}
    </label>
  );
}

/** Faixa de abertura do documento. */
export function PdfHeader({ kicker, title, meta, color = '#4f46e5', children }: { kicker: string; title: React.ReactNode; meta?: React.ReactNode; color?: string; children?: React.ReactNode }) {
  return (
    <header className="pdf-avoid mb-5 overflow-hidden rounded-2xl" style={{ border: '1px solid var(--pdf-line)' }}>
      <div style={{ background: `linear-gradient(120deg, ${color}, ${color}cc)`, color: '#fff', padding: '16px 20px' }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', opacity: .85 }}>{kicker}</div>
        <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-.02em', lineHeight: 1.2, margin: '3px 0 0' }}>{title}</h1>
        {meta && <div style={{ fontSize: 12.5, opacity: .92, marginTop: 5, display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>{meta}</div>}
      </div>
      {children}
    </header>
  );
}

export function PdfFooter() {
  return <footer className="mt-6 flex justify-between border-t pt-2 text-[10.5px]" style={{ borderColor: 'var(--pdf-line)', color: 'var(--pdf-muted)' }}><span>Central de Estudos</span><span>Gerado em {formatBR(todayLocal())}</span></footer>;
}

export function Chip({ color, children }: { color: string; children: React.ReactNode }) {
  return <span style={{ background: `${color}1f`, color, borderRadius: 6, padding: '1px 8px', fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap' }}>{children}</span>;
}
