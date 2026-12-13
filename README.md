# Central de Estudos Inteligente

Aplicativo local para estudo diário (ENEM e vestibulares): banco de questões com caderno de resolução, fórmulas e macetes, aulas com revisões espaçadas (D1/D7/D30), calendário, dashboard e estatísticas reais, busca global, notificações, backup e restauração.

## Tecnologias

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Prisma 6 + **SQLite** · Tiptap 3 (editor rico) · KaTeX · Recharts · Lucide · SWR · Zod · Vitest.

## Banco de dados

O banco é um arquivo SQLite em `prisma/dev.db` (`DATABASE_URL="file:./dev.db"` no `.env`). Nada precisa ser instalado.
Anexos (imagens) ficam em `data/uploads/` — o banco guarda só os metadados.

O schema não usa enums nativos e é portável para PostgreSQL: troque `provider` em `prisma/schema.prisma` e a `DATABASE_URL`, depois rode `npx prisma migrate dev`.

## Como iniciar

```powershell
npm install
npm run setup      # aplica migrations e cria matérias/assuntos iniciais
npm run dev        # http://localhost:3000
```

Produção local: `npm run build` e `npm start`.

Não há login: é um aplicativo de usuário único, local. **Credenciais: não se aplica.**

## Cronograma Semanal (ENEM)

Menu **Cronograma Semanal**: semana atual automática, resumo (horas, sessões, pendências), status por sessão e por conteúdo, visão do dia com linha do tempo, histórico de semanas, reprogramação/duplicação (sessões de recuperação, sempre preservando a original), cadastro manual e **importação por texto com prévia** (formato em `docs/GUIA-FORMATACAO-IA.md`, seção 10). Registrar aula a partir de uma sessão usa o formulário de aulas existente (as revisões D1/D7/D30 continuam geradas por ele) e o cronograma exibe o andamento delas. A Semana 1 está em `scripts/dados/semana-1.txt`; `npm run db:semana1` a cadastra (idempotente).

## Dados de demonstração

Em *Configurações → Dados de demonstração* é possível carregar (e remover com um clique) uma questão, um macete e duas aulas de exemplo. Itens de demonstração são marcados e a remoção não toca nos seus dados.

## Testes

```powershell
npm test
```

Usa um banco isolado (`prisma/test.db`, recriado a cada execução) e cobre: cálculo de D1/D7/D30 (virada de mês/ano, bissexto, sem deslocamento de fuso), estatísticas e taxa de acerto, status de revisão (atrasada), tentativas sequenciais sem sobrescrita, timer (início idempotente, pausa, batimento obsoleto), reagendamento individual e em lote sem duplicar, conclusão/reabertura, exclusão lógica e backup → restauração sem perdas.

## Backup

*Configurações → Backup*: exporta um JSON completo (inclui imagens em base64) e restaura em uma única transação (tudo ou nada). Também exporta CSV de questões, tentativas, fórmulas, aulas e revisões.

## Limitações

- Sem autenticação nem multiusuário.
- SQLite em vez de PostgreSQL (schema portável).
- "Hoje" é a data local do navegador; backups são JSON e podem ficar grandes com muitas imagens.

## Revisão de Vocabulário (flashcards com repetição espaçada)

- Página `/vocabulario` (visão geral, cards, histórico) e sessão em `/vocabulario/revisar` (atalhos: Espaço revela, 1–4 avaliam, Esc sai).
- Algoritmo em `src/lib/srs.ts`: FSRS-4.5 simplificado (estabilidade, dificuldade, curva de esquecimento, passos de aprendizagem em minutos), puro e documentado. Testes: `tests/srs.test.ts` (algoritmo) e `tests/vocab.test.ts` (serviço/banco).
- Cards e histórico ficam em `VocabCard`/`VocabReview` (Prisma) e entram no backup. Editar um card nunca apaga o histórico.
- Configurações em **Configurações → Revisão de vocabulário** (limite por sessão, horário preferencial, botão flutuante, frequência, animações).
- Após atualizar: `npm run db:migrate` (aplica a migração `vocab`) e reinicie o servidor.

## Integração com o Claude (CLI local)

O app chama o **Claude CLI instalado no PC** (`claude -p`, sem chave de API; usa a sua assinatura). Código em `src/server/ai/`.
Cada chamada é isolada (sem skills/MCPs/plugins seus, sem ferramentas nativas) para custar ~1 mil tokens em vez de ~180 mil.

- **Chat** (botão “Claude” no topo ou **Ctrl J**): escolhe modelo (Haiku/Sonnet/Opus) e esforço (baixo→máximo), lê a tela atual (texto visível + trecho selecionado) e, se ligado, consulta seus dados por um **servidor MCP somente leitura** (`scripts/mcp-central.mjs`). A conversa continua entre mensagens (`--resume`).
- **Melhorar revisão**: em `/revisoes/[id]`, “Melhorar com Claude” reorganiza o que você escreveu em tópicos curtos, mantendo suas palavras, e aponta lacunas em relação ao resumo. É uma proposta: nada é gravado até você aceitar (funciona também com a revisão concluída).
- **Simulados** (`/simulados`): questões estilo ENEM (texto-base, 5 alternativas, gabarito, justificativa) a partir das aulas da semana (domingo a sábado). Ao abrir o app depois que a semana termina, o da semana anterior é gerado sozinho (desligue em Configurações). As questões viram `Question` normais (cronômetro, caderno e estatísticas funcionam).
- Para registrar o MCP no seu próprio Claude: `claude mcp add central -- node D:/Desenvolvimento/WQ/scripts/mcp-central.mjs`.
- Após atualizar: `npm run db:migrate`, `npm run build` e reinicie o servidor. Variável opcional `CLAUDE_BIN` aponta para outro executável do CLI.
