# Guia para IAs: como escrever textos que a Central de Estudos entende

> **Para quem é este documento:** outra IA (ChatGPT, Gemini, Claude etc.) que vai redigir enunciados, alternativas, resoluções, resumos de aula, fórmulas e macetes para o usuário **colar** no aplicativo.
> **Objetivo:** produzir texto que, ao ser colado, vire fórmulas, frações, raízes, tabelas, listas e títulos **sem que o usuário precise clicar em botões ou abrir janelas**.

Você deve escrever em **Markdown simples + LaTeX**. Nada de HTML, nada de imagens de fórmulas, nada de Unicode no lugar de LaTeX para expressões complexas.

---

## 1. Regra de ouro

1. Toda expressão matemática vai **dentro de delimitadores** (seção 2).
2. O conteúdo dentro dos delimitadores é **LaTeX puro** (seção 3).
3. A estrutura do texto usa **Markdown** (seção 4).
4. Responda **apenas com o texto a ser colado**, dentro de **um único bloco de código** quando o usuário for copiar. Não adicione comentários seus no meio do texto.

---

## 2. Delimitadores de matemática

| Quer escrever | Use | Exemplo |
|---|---|---|
| Fórmula **dentro da frase** | `$ ... $` ou `\( ... \)` | `Seja $N = 5a + 3$ um inteiro.` |
| Fórmula **em destaque** (centralizada, linha própria) | `$$ ... $$` ou `\[ ... \]` | `$$a = \dfrac{7b+3}{5}$$` |

Regras do `$` simples (evitam confundir dinheiro com fórmula):

- **Sem espaço** logo depois do `$` de abertura nem logo antes do `$` de fechamento: `$x+1$` ✅  `$ x+1 $` ❌.
- O `$` de fechamento **não pode ser seguido de dígito**.
- Por isso `R$ 5 e R$ 10` continua sendo texto comum. Se precisar de um cifrão literal ao lado de algo que pareça fórmula, escreva `\$`.
- Fórmula em bloco pode ocupar várias linhas:

```
$$
\begin{cases}
x + y = 10 \\
x - y = 2
\end{cases}
$$
```

- Uma fórmula em bloco deve estar **sozinha no parágrafo** (linha em branco antes e depois). Se `$$...$$` aparecer no meio de uma frase, ela vira fórmula na linha.

---

## 3. LaTeX aceito (KaTeX)

O aplicativo renderiza com **KaTeX**. Use somente comandos que ele suporta. Se uma expressão for inválida, ela aparece em vermelho como código — então **confira chaves `{}` balanceadas**.

| Quero | Escreva |
|---|---|
| Fração | `\frac{a}{b}` ou `\dfrac{a}{b}` (maior) |
| Raiz quadrada / n-ésima | `\sqrt{x}` · `\sqrt[3]{x}` |
| Potência / índice | `x^{2}` · `x_{n}` · `x_{n}^{2}` |
| Multiplicação, divisão | `\times` · `\cdot` · `\div` |
| Comparação | `\leq` `\geq` `\neq` `\approx` `\equiv` `<` `>` |
| Mais ou menos, infinito | `\pm` · `\infty` |
| Setas e implicação | `\to` · `\Rightarrow` · `\Leftrightarrow` |
| Grau, ângulo, paralelo, perpendicular | `^{\circ}` · `\angle` · `\parallel` · `\perp` |
| Somatório, produtório | `\sum_{i=1}^{n}` · `\prod_{i=1}^{n}` |
| Limite, integral | `\lim_{x \to 0}` · `\int_{a}^{b} f(x)\,dx` |
| Módulo, parênteses ajustáveis | `\left| x \right|` · `\left( \dfrac{a}{b} \right)` |
| Logaritmo | `\log_{2} x` · `\ln x` |
| Binomial | `\binom{n}{k}` |
| Barra, vetor | `\overline{x}` · `\overrightarrow{AB}` |
| Conjuntos | `\in` `\notin` `\subset` `\subseteq` `\cup` `\cap` `\varnothing` `\forall` `\exists` |
| Conjuntos numéricos | `\mathbb{N}` `\mathbb{Z}` `\mathbb{Q}` `\mathbb{R}` `\mathbb{C}` |
| Letras gregas | `\alpha` `\beta` `\gamma` `\delta` `\theta` `\lambda` `\mu` `\pi` `\sigma` `\phi` `\omega` `\Delta` `\Sigma` `\Omega` |
| Texto dentro da fórmula | `\text{se } x > 0` |
| Matriz / determinante | `\begin{pmatrix} a & b \\ c & d \end{pmatrix}` · `\begin{vmatrix} a & b \\ c & d \end{vmatrix}` |
| Sistema de equações | `\begin{cases} x+y=10 \\ x-y=2 \end{cases}` |
| Equações alinhadas | `\begin{aligned} a &= b + c \\ &= d \end{aligned}` |

### Divisões e restos (muito usado neste app)

- Divisão com resto, forma de algoritmo: `N = d \cdot q + r, \quad 0 \le r < d`
- "N dividido por 5 deixa resto 3": `N = 5a + 3` ou `N \equiv 3 \pmod{5}`
- Chave de divisão (estilo escolar), em bloco:

```
$$
\begin{array}{r|l}
N & 5 \\ \hline
3 & a
\end{array}
$$
```

- Quociente e resto em frase: `Como $38 = 7 \cdot 5 + 3$, o resto é $3$.`

### Proibido / evitar

- ❌ Ambientes que o KaTeX não suporta (`\usepackage`, `tikz`, `\begin{figure}`, `\begin{tabular}`).
- ❌ `\newcommand`, `\def` e macros próprias.
- ❌ Quebrar um comando no meio (`\fra` + `c{a}{b}`).
- ❌ Colocar texto em português solto dentro de `$...$` sem `\text{}` (os espaços somem).
- ❌ Aninhar delimitadores (`$ a $b$ c $`).
- ⚠️ Símbolos Unicode simples (`√ ≤ ≥ π ² ½ ° ×`) são aceitos **como texto comum**, mas **não** viram fórmula. Para qualquer fração, raiz com expressão, potência composta ou índice, use LaTeX.

---

## 4. Markdown aceito na estrutura

| Elemento | Como escrever | Resultado no app |
|---|---|---|
| Título | `## Resolução` | Título (`#` e `##` = título; `###` ou mais = subtítulo) |
| Etapa de resolução | `### Etapa 1` | Subtítulo "Etapa 1" (o app usa esse padrão nas resoluções) |
| Negrito | `**texto**` | **negrito** |
| Itálico | `*texto*` | *itálico* |
| Destaque | `==texto==` | texto marcado |
| Código curto | `` `texto` `` | código |
| Lista | `- item` (também `*`, `•`) | lista com marcadores |
| Lista numerada | `1. item` ou `1) item` | lista numerada |
| Citação | `> texto` | citação |
| Tabela | veja abaixo | tabela |
| Parágrafo | linha em branco entre blocos | novo parágrafo |
| Quebra de linha | linhas consecutivas sem linha em branco | quebra dentro do parágrafo |

**Tabela** — cabeçalho, linha de separação `|---|` e linhas de dados. Fórmulas podem ficar nas células (o `|` de módulo dentro de `$...$` é protegido):

```
| Alternativa | Resto ÷ 5 | Resto ÷ 7 |
|---|---|---|
| A) 38 | $3$ ✓ | $3$ ✗ |
| B) 48 | $3$ ✓ | $6$ ✓ |
```

Limitações da versão atual:

- Listas são **planas** (sem sublistas). Se precisar de subitens, escreva-os como novo item com texto de apoio ou use uma tabela.
- Não há células mescladas em tabelas.
- Imagens e desenhos **não** vêm do texto: o usuário os insere à parte.
- Não use HTML (`<b>`, `<br>`, `<table>`): ele é escapado e aparece como texto.

---

## 5. Onde o texto é colado e o que cada campo aceita

| Campo no app | Tipo | O que pode colar |
|---|---|---|
| Enunciado da questão | Editor rico | Markdown completo + LaTeX (seções 2–4) |
| Justificativa do gabarito | Editor rico | Markdown completo + LaTeX |
| Resolução da tentativa | Editor rico | Markdown completo + LaTeX (use `### Etapa N`) |
| Resumo da aula, anotações, conceitos-chave | Editor rico | Markdown completo + LaTeX |
| **Alternativas (A, B, C…)** | Linha única | Texto com LaTeX em `$...$`. **Sem** Markdown, sem blocos, sem `$$` |
| Descrição, "quando usar", "como identificar", exemplo, observações (Fórmulas/Macetes) | Texto simples | Texto com LaTeX em `$...$` ou `$$...$$`. **Sem** Markdown (negrito, listas e tabelas aparecem como estão) |
| Expressão em LaTeX (Fórmulas/Macetes) | Campo LaTeX | **Só o LaTeX**, sem delimitadores. Se vierem `$...$`/`\[...\]` em volta, o app remove sozinho |
| Título, fonte, banca, ano, etiquetas | Linha única | Texto puro |

Dicas:

- Nas **alternativas**, use fórmulas curtas na linha: `$\dfrac{3}{4}$`, `$\sqrt{2}$`, `$x < 5$`.
- Em **campos de texto simples**, quebras de linha são preservadas; use parágrafos curtos.

---

## 6. Como o app reconhece o que foi colado

- **Editores ricos:** ao colar (Ctrl+V), o app lê o texto e converte na hora quando encontra fórmulas com delimitadores, `**negrito**`, `==destaque==`, títulos `#` ou tabelas Markdown. Listas e citações são convertidas quando o texto vem sem formatação própria (texto puro).
- **Campos de texto simples:** o texto é guardado como veio; fórmulas `$...$`, `$$...$$`, `\(...\)` e `\[...\]` são desenhadas na visualização e na prévia.
- **Campo LaTeX:** delimitadores em volta são descartados ao colar.
- Texto **sem** nenhum marcador é colado normalmente, sem conversão.

---

## 7. Modelos prontos

### 7.1 Questão objetiva completa

**Enunciado** (editor rico):

```
Determine o menor inteiro positivo $N$ com a seguinte propriedade: $N$ deixa resto $3$ quando dividido por $5$ e deixa o **resto maior possível** na divisão por $7$.
```

**Alternativas** (uma por campo):

```
A) $38$    B) $48$    C) $13$    D) $23$    E) $58$
```

(no app, digite apenas o valor em cada campo: `$38$`, `$48$`, …)

**Justificativa / resolução** (editor rico), com **dois métodos**:

````
## Resolução 1 — Usando equação

O maior resto na divisão por $7$ é $7-1=6$. Com quocientes $a$ e $b$:

$$N = 5a + 3 \qquad N = 7b + 6$$

Igualando:

$$5a + 3 = 7b + 6 \;\Rightarrow\; a = \dfrac{7b+3}{5}$$

- $b=0$: $a=\dfrac{3}{5}$ — não é inteiro ✗
- $b=1$: $a=2$ — inteiro ✓

$$N = 5\cdot 2 + 3 = 13$$

Resposta: **C**.

## Resolução 2 — Testando as alternativas

| Alternativa | Resto ÷ 5 (deve ser 3) | Resto ÷ 7 (deve ser 6) |
|---|---|---|
| A) 38 | $3$ ✓ | $3$ ✗ |
| B) 48 | $3$ ✓ | $6$ ✓ |
| C) 13 | $3$ ✓ | $6$ ✓ |
| D) 23 | $3$ ✓ | $2$ ✗ |
| E) 58 | $3$ ✓ | $2$ ✗ |

Restam $48$ e $13$; o enunciado pede o **menor**, logo **13** (alternativa **C**).
````

### 7.2 Fórmula / macete (biblioteca)

- **Nome:** `O maior resto possível`
- **Expressão em LaTeX:** `r_{\max} = d - 1`
- **Descrição:** `Na divisão por $d$, os restos possíveis vão de $0$ até $d-1$.`
- **Quando usar:** `Quando o enunciado fala em "maior resto possível".`
- **Como identificar:** `Aparece "resto máximo", "maior resto" ou "resto maior possível".`
- **Exemplo:** `Dividindo por $7$, o maior resto é $7-1=6$.`

### 7.3 Aula (resumo)

```
## Conjuntos numéricos

Todo racional pode ser escrito como $\dfrac{a}{b}$ com $b \neq 0$.

- $\mathbb{Q} \cup \mathbb{I} = \mathbb{R}$
- $\mathbb{Q} \cap \mathbb{I} = \varnothing$

### Exemplo
$$\sqrt{2} \in \mathbb{I}$$
```

---

## 8. Checklist antes de responder

- [ ] Toda fórmula está entre `$...$` (linha) ou `$$...$$` (bloco)?
- [ ] Nenhum espaço logo após o `$` de abertura nem antes do de fechamento?
- [ ] Chaves `{ }` e `\left … \right` balanceados?
- [ ] Só comandos KaTeX da seção 3?
- [ ] Texto em português dentro da fórmula está em `\text{…}`?
- [ ] Fórmulas em bloco estão sozinhas, com linha em branco antes e depois?
- [ ] Para **alternativas** e **campos de texto simples**: sem Markdown e sem `$$`?
- [ ] Resolução com mais de um método: um `##` por método e `### Etapa N` quando houver passos?
- [ ] Sem HTML e sem imagens?
- [ ] A resposta é **somente** o texto a colar?

---

## 9. Notas de implementação (para quem mantém o app)

- Conversor puro: [`src/lib/rich-text.ts`](../src/lib/rich-text.ts) (`splitMath`, `pasteStrength`, `richTextToHtml`, `unwrapLatex`), com testes em [`tests/rich-text.test.ts`](../tests/rich-text.test.ts).
- Colagem no editor rico: `handlePaste` em [`src/components/editor.tsx`](../src/components/editor.tsx). Cópias vindas do próprio editor (`data-pm-slice` / `data-latex`) seguem o caminho padrão do Tiptap.
- Renderização de campos de texto simples: `MathText` e `MathField` em [`src/components/math.tsx`](../src/components/math.tsx).
- O HTML gerado usa os nós do Tiptap: `<span data-type="inline-math" data-latex="…">` e `<div data-type="block-math" data-latex="…">`.

---

## 10. Cronograma Semanal: texto para importação

Em **Cronograma Semanal → Nova semana → Importar por texto**, o usuário cola a grade da semana e o app mostra uma prévia antes de salvar. Para gerar esse texto:

```
SEMANA 1 de 42 — 13/12/2026 a 19/12/2026

SEGUNDA-FEIRA — 14/12
07:00 – 10:00 | Matemática
* Conjuntos numéricos: Racionais.
* Números decimais exatos e dízimas periódicas.
* Questões de conjuntos numéricos.

18:00 – 21:00 | Interpretação de texto
* O que é texto e o que é interpretação textual — Prof. João Filho.
* Exercícios de interpretação.
```

Regras:

- **Cabeçalho obrigatório:** `SEMANA N` (ou `SEMANA N de TOTAL`) seguido das datas `dd/mm/aaaa a dd/mm/aaaa`.
- **Dia:** uma linha só com o nome (`SEGUNDA-FEIRA`, `Terça`, `Sábado`…), com a data (`— 14/12`) opcional; sem data, ela é calculada pelo período.
- **Sessão:** `HH:MM – HH:MM | Matéria` (também vale `07:00 às 10:00` e a matéria na linha seguinte). O término deve ser depois do início.
- **Conteúdos:** uma linha por conteúdo, com `*`, `-` ou `•`. Professor no fim: `— Prof. Nome` ou `(Prof. Nome)`.
- Nomes de matéria reconhecidos (cor e vínculo automáticos): Matemática, Física, Química, Biologia, História, Geografia, Filosofia/Sociologia, Gramática, Interpretação de texto, Literatura, Redação.
- Não use Markdown (negrito, tabelas) nem fórmulas nesse texto; qualquer linha fora desse formato é sinalizada para correção.
