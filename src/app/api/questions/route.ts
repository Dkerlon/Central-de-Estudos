import { body, handler, json, qs } from '@/server/http';
import { questionSchema } from '@/server/schemas';
import { createQuestion, listQuestions } from '@/server/services/questions';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  const p = qs(req);
  const year = Number(p.get('year'));
  return json(
    await listQuestions({
      q: p.get('q') ?? undefined,
      subjectId: p.get('subjectId') || undefined,
      topicId: p.get('topicId') || undefined,
      subtopicId: p.get('subtopicId') || undefined,
      difficulty: p.get('difficulty') || undefined,
      source: p.get('source') || undefined,
      kind: p.get('kind') || undefined,
      year: Number.isFinite(year) && year > 0 ? year : undefined,
      tag: p.get('tag') || undefined,
      favorite: p.get('favorite') === '1',
      status: p.get('status') || undefined,
      sort: p.get('sort') || undefined,
    }),
  );
});

export const POST = handler(async (req) => json(await createQuestion(await body(req, questionSchema)), 201));
