import { body, handler, json } from '@/server/http';
import { notebookPageSchema } from '@/server/schemas';
import { deletePage, patchPage } from '@/server/services/notebook';

export const dynamic = 'force-dynamic';

export const PATCH = handler<{ id: string; pageId: string }>(async (req, { params }) => json(await patchPage(params.id, params.pageId, await body(req, notebookPageSchema))));
export const DELETE = handler<{ id: string; pageId: string }>(async (_req, { params }) => json(await deletePage(params.id, params.pageId)));
