'use client';
import * as React from 'react';
import katex from 'katex';
import { cn } from '@/lib/utils';
import { Textarea } from './ui';
import { splitMath, unwrapLatex } from '@/lib/rich-text';

export function renderLatex(latex: string, display = false): { html: string; error: boolean } {
  try {
    return { html: katex.renderToString(latex, { displayMode: display, throwOnError: true, strict: 'ignore', trust: false }), error: false };
  } catch {
    return { html: '', error: true };
  }
}

export function Latex({ children, display = false, className }: { children: string; display?: boolean; className?: string }) {
  const r = React.useMemo(() => renderLatex(children, display), [children, display]);
  if (!children.trim()) return null;
  if (r.error) return <code className={cn('rounded bg-danger-soft px-1 text-danger', className)}>{children}</code>;
  return <span className={className} dangerouslySetInnerHTML={{ __html: r.html }} />;
}

/** Texto simples com LaTeX: $...$ e \(...\) na linha; $$...$$ e \[...\] em bloco. O restante é escapado pelo React. */
export function MathText({ text, className }: { text: string; className?: string }) {
  const parts = React.useMemo(() => splitMath(text), [text]);
  return (
    <span className={cn('whitespace-pre-wrap', className)}>
      {parts.map((p, i) => (p.type === 'text' ? <React.Fragment key={i}>{p.value}</React.Fragment> : <Latex key={i} display={p.type === 'block'}>{p.value}</Latex>))}
    </span>
  );
}

/* Paleta de símbolos. "#" marca onde fica o cursor após inserir. */
export const MATH_PALETTE: { group: string; items: { label: string; latex: string; tip?: string }[] }[] = [
  { group: 'Estruturas', items: [
    { label: 'a/b', latex: '\\frac{#}{}', tip: 'Fração' },
    { label: '√', latex: '\\sqrt{#}', tip: 'Raiz quadrada' },
    { label: 'ⁿ√', latex: '\\sqrt[n]{#}', tip: 'Raiz n-ésima' },
    { label: 'xⁿ', latex: '^{#}', tip: 'Potência' },
    { label: 'xₙ', latex: '_{#}', tip: 'Índice' },
    { label: 'Σ', latex: '\\sum_{i=1}^{n} #', tip: 'Somatório' },
    { label: '∏', latex: '\\prod_{i=1}^{n} #', tip: 'Produtório' },
    { label: '∫', latex: '\\int_{a}^{b} # \\, dx', tip: 'Integral' },
    { label: 'lim', latex: '\\lim_{x \\to #}', tip: 'Limite' },
    { label: '|x|', latex: '\\left| # \\right|', tip: 'Módulo' },
    { label: '( )', latex: '\\left( # \\right)', tip: 'Parênteses ajustáveis' },
    { label: 'C(n,k)', latex: '\\binom{n}{#}', tip: 'Binomial' },
    { label: 'log', latex: '\\log_{#}', tip: 'Logaritmo' },
    { label: 'x̄', latex: '\\overline{#}', tip: 'Barra / média' },
    { label: '→AB', latex: '\\overrightarrow{#}', tip: 'Vetor' },
  ] },
  { group: 'Operadores', items: [
    { label: '±', latex: '\\pm ' }, { label: '×', latex: '\\times ' }, { label: '÷', latex: '\\div ' }, { label: '·', latex: '\\cdot ' },
    { label: '≈', latex: '\\approx ' }, { label: '≠', latex: '\\neq ' }, { label: '≤', latex: '\\leq ' }, { label: '≥', latex: '\\geq ' },
    { label: '<', latex: '< ' }, { label: '>', latex: '> ' }, { label: '≡', latex: '\\equiv ' }, { label: '∝', latex: '\\propto ' },
    { label: '→', latex: '\\to ' }, { label: '⇒', latex: '\\Rightarrow ' }, { label: '⇔', latex: '\\Leftrightarrow ' }, { label: '∞', latex: '\\infty ' },
    { label: '°', latex: '^{\\circ}' }, { label: '…', latex: '\\ldots ' }, { label: '∠', latex: '\\angle ' }, { label: '∥', latex: '\\parallel ' }, { label: '⊥', latex: '\\perp ' },
  ] },
  { group: 'Conjuntos', items: [
    { label: '∈', latex: '\\in ' }, { label: '∉', latex: '\\notin ' }, { label: '⊂', latex: '\\subset ' }, { label: '⊆', latex: '\\subseteq ' },
    { label: '∪', latex: '\\cup ' }, { label: '∩', latex: '\\cap ' }, { label: '∅', latex: '\\varnothing ' }, { label: '∀', latex: '\\forall ' }, { label: '∃', latex: '\\exists ' },
    { label: 'ℕ', latex: '\\mathbb{N}' }, { label: 'ℤ', latex: '\\mathbb{Z}' }, { label: 'ℚ', latex: '\\mathbb{Q}' }, { label: 'ℝ', latex: '\\mathbb{R}' }, { label: 'ℂ', latex: '\\mathbb{C}' },
  ] },
  { group: 'Gregas', items: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'mu', 'pi', 'rho', 'sigma', 'phi', 'omega', 'Delta', 'Sigma', 'Omega'].map((g) => ({ label: katexLabel(g), latex: `\\${g} ` })) },
  { group: 'Matrizes e sistemas', items: [
    { label: 'Matriz 2×2', latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
    { label: 'Matriz 3×3', latex: '\\begin{pmatrix} a & b & c \\\\ d & e & f \\\\ g & h & i \\end{pmatrix}' },
    { label: 'Determinante', latex: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}' },
    { label: 'Sistema 2×2', latex: '\\begin{cases} a_1 x + b_1 y = c_1 \\\\ a_2 x + b_2 y = c_2 \\end{cases}' },
    { label: 'Equações alinhadas', latex: '\\begin{aligned} a &= b + c \\\\ &= d \\end{aligned}' },
  ] },
];

function katexLabel(g: string) {
  const map: Record<string, string> = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω' };
  return map[g] ?? g;
}

/** Campo LaTeX com paleta de símbolos e pré-visualização ao vivo. */
export function MathField({ value, onChange, rows = 3, display = true, placeholder = 'Ex.: \\frac{a+b}{2}', autoFocus, compact }: { value: string; onChange: (v: string) => void; rows?: number; display?: boolean; placeholder?: string; autoFocus?: boolean; compact?: boolean }) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [group, setGroup] = React.useState(0);

  const insert = (snippet: string) => {
    const el = ref.current;
    const marker = snippet.indexOf('#');
    const clean = snippet.replace('#', '');
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    // Se há texto selecionado, ele vai para dentro do marcador (ex.: selecionar "x" e clicar em √)
    const text = marker >= 0 && selected ? snippet.replace('#', selected) : clean;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    const caret = start + (marker >= 0 ? (selected ? text.length : marker) : text.length);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caret, caret); });
  };

  const r = React.useMemo(() => renderLatex(value, display), [value, display]);

  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-border bg-subtle/60 p-1.5">
        <div className="mb-1.5 flex flex-wrap gap-1">
          {MATH_PALETTE.map((g, i) => (
            <button key={g.group} type="button" onClick={() => setGroup(i)} className={cn('rounded-md px-2 py-0.5 text-[12px] font-medium', group === i ? 'bg-card shadow-sm' : 'text-muted hover:text-fg')}>{g.group}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {MATH_PALETTE[group].items.map((it) => (
            <button key={it.label + it.latex} type="button" title={it.tip ?? it.latex} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(it.latex)} className="min-w-8 rounded-md border border-border bg-card px-2 py-1 text-[13px] hover:border-primary hover:text-primary">{it.label}</button>
          ))}
        </div>
      </div>
      <Textarea ref={ref} value={value} autoFocus={autoFocus} onChange={(e) => onChange(unwrapLatex(e.target.value))} rows={rows} spellCheck={false} placeholder={placeholder} className="font-mono text-[13px]" />
      {!compact && (
        <div className={cn('flex min-h-[56px] items-center justify-center overflow-x-auto rounded-lg border border-dashed border-border px-3 py-3', r.error && 'border-danger/40 bg-danger-soft')}>
          {!value.trim() ? <span className="text-[12.5px] text-muted">A pré-visualização aparece aqui</span> : r.error ? <span className="text-[12.5px] text-danger">Expressão LaTeX inválida — confira chaves e comandos.</span> : <span dangerouslySetInnerHTML={{ __html: r.html }} />}
        </div>
      )}
    </div>
  );
}
