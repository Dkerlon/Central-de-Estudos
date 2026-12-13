'use client';
import * as React from 'react';
import Link from 'next/link';
import { Pencil, Trash2, Link2 } from 'lucide-react';
import { FORMULA_KINDS, label } from '@/lib/constants';
import type { FormulaItem } from '@/lib/types';
import { Badge, Card, SubjectBadge } from './ui';
import { Latex, MathText } from './math';

export function FormulaCard({ formula: f, compact, onEdit, onDelete }: { formula: FormulaItem; compact?: boolean; onEdit?: () => void; onDelete?: () => void }) {
  const sections: [string, string][] = [['Como funciona', f.description], ['Quando usar', f.whenToUse], ['Como identificar na questão', f.howToIdentify], ['Exemplo', f.example], ['Observações e limitações', f.notes]];
  return (
    <Card className="anim-fade p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="primary">{label(FORMULA_KINDS, f.kind)}</Badge>
            <SubjectBadge subject={f.subject} />
            {f.topic && <Badge>{f.topic.name}</Badge>}
            {f.isApproximation && <Badge tone="warn">≈ aproximação (não é igualdade exata)</Badge>}
          </div>
          <h3 className="mt-1.5 text-[15px] font-semibold">{f.name}</h3>
        </div>
        <div className="flex items-center gap-1">
          {onEdit && <button onClick={onEdit} aria-label="Editar" className="rounded-md p-1.5 text-muted hover:bg-subtle hover:text-fg"><Pencil className="h-4 w-4" /></button>}
          {onDelete && <button onClick={onDelete} aria-label="Excluir" className="rounded-md p-1.5 text-muted hover:bg-danger-soft hover:text-danger"><Trash2 className="h-4 w-4" /></button>}
        </div>
      </div>
      {f.latex && <div className="my-3 overflow-x-auto rounded-lg bg-subtle/70 px-4 py-3 text-center text-[17px]"><Latex display>{f.latex}</Latex></div>}
      <div className="space-y-2.5">
        {sections.filter(([, v]) => v.trim()).slice(0, compact ? 3 : 9).map(([k, v]) => (
          <div key={k}>
            <div className="text-[11.5px] font-semibold tracking-wide text-muted uppercase">{k}</div>
            <div className="text-[13.5px] leading-relaxed"><MathText text={v} /></div>
          </div>
        ))}
      </div>
      {(f.tags.length > 0 || f.questionCount > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5">
          {f.tags.map((t) => <Badge key={t.id}>#{t.name}</Badge>)}
          {f.questionCount > 0 && (
            <span className="ml-auto flex items-center gap-1 text-[12px] text-muted"><Link2 className="h-3 w-3" /> usada em {f.questionCount} questão{f.questionCount === 1 ? '' : 'ões'}</span>
          )}
        </div>
      )}
      {!compact && f.questions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">{f.questions.slice(0, 6).map((q) => <Link key={q.id} href={`/questoes/${q.id}`} className="rounded-md bg-subtle px-2 py-0.5 text-[12px] hover:text-primary">{q.title}</Link>)}</div>
      )}
    </Card>
  );
}
