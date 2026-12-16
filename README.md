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

## Flashcards (vocabulário + conhecimentos teóricos)

- Hub em `/flashcards` (visão geral, cartões, baralhos, estatísticas, histórico) e revisão em `/flashcards/revisar` (Espaço revela, 1–4 avaliam: Novamente/Difícil/Bom/Fácil, Esc sai; atalhos não disparam enquanto você digita). `/vocabulario` redireciona para cá.
- **Unificado com o vocabulário antigo**: as tabelas físicas `VocabCard`/`VocabReview` foram mantidas (modelos Prisma `Flashcard`/`FlashcardReview`), então palavras e histórico anteriores continuam intactos. Cartões têm `category` `VOCAB` ou `THEORY`, matéria/assunto/subassunto/aula, baralho, tags, nível, imagens e campos de vocabulário (contexto, exemplo, sinônimos).
- Algoritmo: FSRS-4.5 em `src/lib/srs.ts`, o mesmo para os dois tipos. As revisões D1/D7/D30 das aulas (`Review`) são independentes. "Dominado" = intervalo ≥ 21 dias e ≥ 3 revisões (um único "Fácil" não basta).
- Aula: seção "Flashcards desta aula" (totais, pendentes, dominados, difíceis, última revisão) e "Gerar flashcards com Claude". Excluir a aula **não** apaga os cartões (eles são desvinculados, com confirmação).
- Importação/exportação JSON e CSV, importação em lote de vocabulário (uma palavra por linha, `palavra - significado`), simulação e detecção de duplicados. Dashboard e Treino do dia mostram os pendentes; o botão flutuante de vocabulário pode ser desligado em Configurações.
- Testes: `tests/srs.test.ts`, `tests/vocab.test.ts`, `tests/flashcards.test.ts` (CRUD, filas/FSRS, geração com Claude simulado, cancelamento, duplicidade, importação, backup).

### Geração de cartões com o Claude CLI

- Roda **somente no servidor** (`src/server/services/flashcard-ai.ts` + `src/server/ai/claude.ts`): `claude -p` sem shell, argumentos em array, prompt por stdin, sem ferramentas/MCP/skills, `--json-schema` para saída validada (e revalidada com zod), timeout, cancelamento (mata o processo) e no máximo 2 chamadas simultâneas. O texto da aula vai delimitado como **dado** (`<material>`), nunca como instrução; o Claude não deve inventar conteúdo e informa assuntos sem material suficiente.
- Fluxo: gerar → **prévia** (editar, excluir, regenerar, selecionar) → aprovar. **Nada é gravado antes da aprovação**; a aprovação é atômica (sem duplicar em duplo clique) e ignora cartões repetidos. Só uma geração por vez; ela continua em segundo plano enquanto você navega (`/flashcards/gerar?g=ID`).
- Verificação: **Configurações → Claude CLI** (instalado? logado? geração de teste). Se não estiver logado, rode `claude` no terminal e faça login; `CLAUDE_BIN` aponta para um executável em outro lugar.

## Integração com o Claude (CLI local)

O app chama o **Claude CLI instalado no PC** (`claude -p`, sem chave de API; usa a sua assinatura). Código em `src/server/ai/`.
Cada chamada é isolada (sem skills/MCPs/plugins seus, sem ferramentas nativas) para custar ~1 mil tokens em vez de ~180 mil.

- **Chat** (botão “Claude” no topo ou **Ctrl J**): escolhe modelo (Haiku/Sonnet/Opus) e esforço (baixo→máximo), lê a tela atual (texto visível + trecho selecionado) e, se ligado, consulta seus dados por um **servidor MCP somente leitura** (`scripts/mcp-central.mjs`). A conversa continua entre mensagens (`--resume`).
- **Melhorar revisão**: em `/revisoes/[id]`, “Melhorar com Claude” reorganiza o que você escreveu em tópicos curtos, mantendo suas palavras, e aponta lacunas em relação ao resumo. É uma proposta: nada é gravado até você aceitar (funciona também com a revisão concluída).
- **Simulados** (`/simulados`): questões estilo ENEM (texto-base, 5 alternativas, gabarito, justificativa) a partir das aulas da semana (domingo a sábado). Ao abrir o app depois que a semana termina, o da semana anterior é gerado sozinho (desligue em Configurações). As questões viram `Question` normais (cronômetro, caderno e estatísticas funcionam).
- Para registrar o MCP no seu próprio Claude: `claude mcp add central -- node D:/Desenvolvimento/WQ/scripts/mcp-central.mjs`.
- Após atualizar: `npm run db:migrate`, `npm run build` e reinicie o servidor. Variável opcional `CLAUDE_BIN` aponta para outro executável do CLI.

## Estudo para o ENEM (novidades)

- **Importar questões** (`/questoes/importar`): fotos, PDFs ou texto viram questões; o Claude resolve, sugere matéria/assunto e você confere antes de salvar.
- **Redação** (`/redacao`): correção pelas 5 competências (0–200 cada), evolução das notas e banco de repertório.
- **Treino do dia** (`/treino`): questões erradas voltam após 1, 3, 7, 15 e 30 dias de acertos seguidos; junta as revisões de aulas e o vocabulário.
- **Metas e contagem regressiva** no dashboard (data do ENEM e metas semanais em Configurações).
- **Modo prova** nos simulados: cronômetro regressivo, sem gabarito, resultado por área e nota estimada.
- **Relatório semanal** (`/relatorio`): resumo escrito pelo Claude com os números reais da semana.
