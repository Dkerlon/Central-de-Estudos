'use client';
import * as React from 'react';
import { Languages, Lightbulb, Sparkles } from 'lucide-react';
import { useApi } from '@/lib/api';
import { CATEGORY_NAME, SOURCE_LABEL, STAGE_LABEL, type FcCategory, type FcDeck, type FcStage, type Flashcard } from '@/lib/flashcards';
import { cn } from '@/lib/utils';
import { Badge } from './ui';
import { Md } from './markdown';

const IMG = /!\[([^\]]*)\]\((\/api\/files\/[A-Za-z0-9_-]+)\)/g;

/** Texto de cartão: Markdown simples + LaTeX ($…$) + imagens enviadas pelo app (`![](/api/files/ID)`). */
export function FcText({ text, className, inline }: { text: string; className?: string; inline?: boolean }) {
  const md = cn('text-[length:inherit] leading-[inherit]', inline && 'inline space-y-0 [&_p]:inline');
  const parts: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(IMG)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(<Md key={`t${i}`} text={text.slice(last, at)} className={md} />);
    // eslint-disable-next-line @next/next/no-img-element
    parts.push(<img key={`i${i}`} src={m[2]} alt={m[1] || 'Imagem do cartão'} className="mx-auto my-2 max-h-56 max-w-full rounded-lg border border-border object-contain" />);
    last = at + m[0].length;
    i++;
  }
  if (last < text.length) parts.push(<Md key={`t${i}`} text={text.slice(last)} className={md} />);
  return inline ? <span className={className}>{parts}</span> : <div className={cn('fc-text', className)}>{parts}</div>;
}

export const CAT_ICON = { VOCAB: Languages, THEORY: Lightbulb } as const;

export function CategoryBadge({ category }: { category: FcCategory }) {
  const Icon = CAT_ICON[category];
  return <Badge tone={category === 'VOCAB' ? 'primary' : 'neutral'} className="gap-1"><Icon className="h-3 w-3" />{CATEGORY_NAME[category]}</Badge>;
}

const STAGE_TONE = { new: 'neutral', learning: 'warn', mastered: 'success' } as const;
export const StageBadge = ({ stage }: { stage: FcStage }) => <Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Badge>;

export const SourceBadge = ({ source }: { source: string }) => (source === 'CLAUDE' ? <Badge tone="primary" className="gap-1"><Sparkles className="h-3 w-3" />{SOURCE_LABEL.CLAUDE}</Badge> : source === 'IMPORT' ? <Badge>{SOURCE_LABEL.IMPORT}</Badge> : null);

export const useDecks = () => useApi<FcDeck[]>('/api/flashcards/decks');

/** Texto de apoio do verso (vocabulário: frase, exemplo, sinônimos…; teórico: exemplo e observações). */
export function BackExtras({ c }: { c: Pick<Flashcard, 'category' | 'context' | 'example' | 'synonyms' | 'antonyms' | 'notes'> }) {
  const rows: [string, string, boolean?][] = [['Frase', c.context, true], ['Exemplo', c.example, true], ['Sinônimos', c.synonyms], ['Antônimos', c.antonyms], ['Observações', c.notes]];
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <div className="space-y-2.5 text-[14px]">
      {shown.map(([l, v, em]) => (
        <div key={l} className="rounded-xl bg-subtle px-3.5 py-2.5"><span className="mr-2 text-[11px] font-semibold tracking-wide text-muted uppercase">{l}</span>{em ? <em><FcText text={`“${v}”`} inline /></em> : <FcText text={v} inline />}</div>
      ))}
    </div>
  );
}
