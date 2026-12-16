import { handler, json } from '@/server/http';
import { claudeCheck, claudeTest } from '@/server/services/flashcard-ai';

export const dynamic = 'force-dynamic';

/** Verifica instalação e login do Claude CLI (sem gastar tokens). */
export const GET = handler(async () => json(await claudeCheck()));
/** Geração de teste real (mínima). */
export const POST = handler(async () => json(await claudeTest()));
