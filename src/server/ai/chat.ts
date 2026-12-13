import { z } from 'zod';

export const chatSchema = z.object({
  message: z.string().trim().min(1, 'Escreva uma mensagem.').max(8000),
  model: z.string().optional(),
  effort: z.string().optional(),
  sessionId: z.string().max(80).nullish(),
  /** Acesso de leitura aos dados do app via MCP. */
  data: z.boolean().default(true),
  screen: z
    .object({
      path: z.string().max(300).default(''),
      title: z.string().max(300).default(''),
      text: z.string().max(30000).default(''),
      selection: z.string().max(4000).default(''),
    })
    .nullish(),
});
export type ChatInput = z.infer<typeof chatSchema>;

/** Monta a mensagem do turno: bloco [TELA ATUAL] (se o aluno liberou) + a pergunta. */
export function buildChatPrompt(i: ChatInput): string {
  const s = i.screen;
  if (!s || (!s.text && !s.path)) return i.message;
  const lines = ['[TELA ATUAL]', `Rota: ${s.path || '(desconhecida)'}`, `Título: ${s.title || '-'}`];
  if (s.selection) lines.push(`Trecho selecionado pelo aluno:\n"""\n${s.selection}\n"""`);
  if (s.text) lines.push(`Texto visível:\n"""\n${s.text}\n"""`);
  lines.push('[/TELA ATUAL]', '', `Pergunta do aluno: ${i.message}`);
  return lines.join('\n');
}
