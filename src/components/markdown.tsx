'use client';
import * as React from 'react';
import { Latex } from './math';
import { splitMath } from '@/lib/rich-text';
import { cn } from '@/lib/utils';

/** Markdown mínimo e seguro (sem HTML cru): títulos, listas, código, **negrito**, *itálico*, `código` e LaTeX. */
function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  splitMath(text).forEach((p, i) => {
    if (p.type !== 'text') { out.push(<Latex key={`${key}m${i}`} display={p.type === 'block'}>{p.value}</Latex>); return; }
    const re = /(\*\*[^*]+\*\*|`[^`]+`|(?<![*\w])\*[^*\s][^*]*\*(?![*\w]))/g;
    let last = 0;
    for (const m of p.value.matchAll(re)) {
      const at = m.index ?? 0;
      if (at > last) out.push(p.value.slice(last, at));
      const t = m[0];
      if (t.startsWith('**')) out.push(<strong key={`${key}b${i}-${at}`}>{t.slice(2, -2)}</strong>);
      else if (t.startsWith('`')) out.push(<code key={`${key}c${i}-${at}`} className="rounded bg-subtle px-1 py-px text-[0.9em]">{t.slice(1, -1)}</code>);
      else out.push(<em key={`${key}e${i}-${at}`}>{t.slice(1, -1)}</em>);
      last = at + t.length;
    }
    if (last < p.value.length) out.push(p.value.slice(last));
  });
  return out;
}

type Block = { t: 'p' | 'h' | 'ul' | 'ol' | 'code' | 'math'; text?: string; level?: number; items?: string[] };

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.trimStart().startsWith('```')) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) buf.push(lines[i++]);
      i++;
      blocks.push({ t: 'code', text: buf.join('\n') });
      continue;
    }
    if (l.trim().startsWith('$$') && !l.trim().slice(2).includes('$$')) {
      const buf = [l.trim().slice(2)];
      i++;
      while (i < lines.length && !lines[i].includes('$$')) buf.push(lines[i++]);
      if (i < lines.length) buf.push(lines[i++].replace('$$', ''));
      blocks.push({ t: 'math', text: buf.join('\n') });
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { blocks.push({ t: 'h', level: h[1].length, text: h[2] }); i++; continue; }
    if (/^\s*[-*•]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ''));
      blocks.push({ t: 'ul', items });
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      blocks.push({ t: 'ol', items });
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*[-*•]\s|\s*\d+[.)]\s|```)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push({ t: 'p', text: buf.join('\n') });
  }
  return blocks;
}

export function Md({ text, className }: { text: string; className?: string }) {
  const blocks = React.useMemo(() => parseBlocks(text), [text]);
  return (
    <div className={cn('space-y-2 text-[13.5px] leading-relaxed', className)}>
      {blocks.map((b, i) => {
        const k = `b${i}`;
        if (b.t === 'h') return <p key={k} className={cn('font-semibold', b.level === 1 ? 'text-[15px]' : 'text-[14px]')}>{inline(b.text!, k)}</p>;
        if (b.t === 'ul') return <ul key={k} className="list-disc space-y-1 pl-5">{b.items!.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</ul>;
        if (b.t === 'ol') return <ol key={k} className="list-decimal space-y-1 pl-5">{b.items!.map((it, j) => <li key={j}>{inline(it, `${k}-${j}`)}</li>)}</ol>;
        if (b.t === 'code') return <pre key={k} className="overflow-x-auto rounded-lg bg-subtle p-2.5 text-[12.5px]"><code>{b.text}</code></pre>;
        if (b.t === 'math') return <div key={k} className="overflow-x-auto"><Latex display>{b.text!}</Latex></div>;
        return <p key={k} className="whitespace-pre-wrap">{inline(b.text!, k)}</p>;
      })}
    </div>
  );
}
