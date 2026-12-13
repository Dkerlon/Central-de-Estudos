import { body, getToday, handler } from '@/server/http';
import { parseEffort, parseModel, streamClaude } from '@/server/ai/claude';
import { buildChatPrompt, chatSchema } from '@/server/ai/chat';
import { CHAT_SYSTEM } from '@/server/ai/prompts';

export const dynamic = 'force-dynamic';
export const maxDuration = 600;

/** Chat em streaming (Server-Sent Events): eventos session, delta, tool, done, error. */
export const POST = handler(async (req) => {
  const d = await body(req, chatSchema);
  const today = getToday(req);
  const enc = new TextEncoder();
  const ac = new AbortController();
  req.signal.addEventListener('abort', () => ac.abort());
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (event: string, data: unknown) => { try { ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { /* cliente saiu */ } };
      try {
        for await (const ev of streamClaude({
          prompt: buildChatPrompt(d),
          system: CHAT_SYSTEM(today),
          model: parseModel(d.model, 'sonnet'),
          effort: parseEffort(d.effort, 'medium'),
          resume: d.sessionId || undefined,
          persist: true,
          data: d.data,
          signal: ac.signal,
          timeoutMs: 600_000,
        })) {
          if (ev.type === 'session') send('session', { id: ev.id });
          else if (ev.type === 'delta') send('delta', { text: ev.text });
          else if (ev.type === 'tool') send('tool', { name: ev.name });
          else if (ev.type === 'done') send('done', { sessionId: ev.sessionId, costUsd: ev.costUsd });
        }
      } catch (e) {
        send('error', { message: (e as Error).message, status: (e as { status?: number }).status ?? 500 });
      } finally {
        try { ctrl.close(); } catch { /* já fechado */ }
      }
    },
    cancel() { ac.abort(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' } });
});
