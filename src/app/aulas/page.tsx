'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BookOpenCheck, Plus } from 'lucide-react';
import { qsOf, useApi } from '@/lib/api';
import { excerpt } from '@/lib/html';
import { formatBR } from '@/lib/dates';
import type { TagLite } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Segmented, Select, Skeleton, SubjectBadge } from '@/components/ui';
import { useSubjects } from '@/components/pickers';
import { StageBadge } from '@/components/review-bits';

type LessonRow = {
  id: string; title: string; studiedOn: string; summaryHtml: string; isDemo: boolean;
  subject: { id: string; name: string; color: string; icon: string } | null; topic: { name: string } | null;
  tags: TagLite[]; reviews: { id: string; stage: string; status: string; scheduledDate: string }[];
};

export default function LessonsPage() {
  return <React.Suspense fallback={<Skeleton className="h-96" />}><Inner /></React.Suspense>;
}

function Inner() {
  const router = useRouter();
  const sp = useSearchParams();
  const [subjectId, setSubjectId] = React.useState(sp.get('subjectId') ?? '');
  const { data: subjects } = useSubjects();
  const { data, error, isLoading } = useApi<LessonRow[]>(`/api/lessons${qsOf({ subjectId })}`);
  return (
    <>
      <PageHeader
        title="Aulas registradas"
        subtitle="Cada aula gera revisões D1, D7 e D30."
        actions={
          <>
            <Segmented value="aulas" onChange={(v) => v === 'revisoes' && router.push('/revisoes')} options={[{ value: 'revisoes', label: 'Revisões' }, { value: 'aulas', label: 'Aulas' }]} />
            <Link href="/aulas/nova"><Button variant="primary"><Plus className="h-4 w-4" /> Registrar aula</Button></Link>
          </>
        }
      />
      <div className="mb-4">
        <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-auto" aria-label="Matéria">
          <option value="">Todas as matérias</option>
          {subjects?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </div>
      {error ? <ErrorState message={error.message} />
        : isLoading && !data ? <div className="space-y-2"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
        : !data?.length ? <EmptyState icon={BookOpenCheck} title="Nenhuma aula registrada" description="Registre o que você estudou hoje e o aplicativo agenda as revisões espaçadas para você." action={<Link href="/aulas/nova"><Button variant="primary"><Plus className="h-4 w-4" /> Registrar aula</Button></Link>} />
        : (
          <div className="space-y-2">
            {data.map((l) => (
              <Link key={l.id} href={`/aulas/${l.id}`} className="anim-fade block">
                <Card className="p-4 transition hover:border-primary/50 hover:shadow-sm">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SubjectBadge subject={l.subject} />
                    {l.topic && <Badge>{l.topic.name}</Badge>}
                    {l.isDemo && <Badge tone="warn">demo</Badge>}
                    <span className="ml-auto text-[12.5px] text-muted">Estudada em {formatBR(l.studiedOn)}</span>
                  </div>
                  <h3 className="mt-1.5 text-[14.5px] font-semibold">{l.title}</h3>
                  {l.summaryHtml && <p className="mt-0.5 line-clamp-1 text-[13px] text-muted">{excerpt(l.summaryHtml, 160)}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {[...l.reviews].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)).map((r) => (
                      <span key={r.id} className="flex items-center gap-1 text-[12px] text-muted"><StageBadge stage={r.stage} />{formatBR(r.scheduledDate)}{r.status === 'DONE' && <span className="text-success">✓</span>}</span>
                    ))}
                    {l.tags.map((t) => <Badge key={t.id}>#{t.name}</Badge>)}
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
    </>
  );
}
