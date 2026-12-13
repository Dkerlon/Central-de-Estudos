import { body, handler, json, qs } from '@/server/http';
import { lessonSchema } from '@/server/schemas';
import { createLesson, listLessons } from '@/server/services/lessons';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => json(await listLessons({ subjectId: qs(req).get('subjectId') || undefined })));
export const POST = handler(async (req) => json(await createLesson(await body(req, lessonSchema)), 201));
