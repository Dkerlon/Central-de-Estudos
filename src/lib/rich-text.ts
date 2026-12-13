/**
 * Conversão de TEXTO COLADO (Markdown + LaTeX) em HTML aceito pelo editor Tiptap do app.
 * Funções puras (sem DOM) para poderem ser testadas. Contrato documentado em docs/GUIA-FORMATACAO-IA.md.
 */

export type MathPart = { type: 'text' | 'inline' | 'block'; value: string };

/**
 * Delimitadores de matemática reconhecidos:
 *   $$...$$  e  \[...\]   → bloco      |   $...$  e  \(...\)   → na linha
 * `$` simples só vale quando colado ao conteúdo ("$x$"), nunca antes de espaço nem depois de dígito:
 * assim "R$ 5 e R$ 10" continua sendo texto comum.
 */
const MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$(?=[^\s$])((?:[^$\n\\]|\\.)*?)(?<![\s\\])\$(?!\d)/g;

export function splitMath(text: string): MathPart[] {
  const out: MathPart[] = [];
  let last = 0;
  for (const m of text.matchAll(MATH_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ type: 'text', value: text.slice(last, i) });
    const block = m[1] ?? m[2];
    const latex = (block ?? m[3] ?? m[4] ?? '').trim();
    if (latex) out.push({ type: block !== undefined ? 'block' : 'inline', value: latex });
    else out.push({ type: 'text', value: m[0] });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
  return out;
}

export const hasMath = (text: string) => splitMath(text).some((p) => p.type !== 'text');

/** Se o valor inteiro vem embrulhado em delimitadores ($$..$$, $..$, \[..\], \(..\)), devolve só o LaTeX. */
export function unwrapLatex(value: string): string {
  const t = value.trim();
  const parts = splitMath(t);
  if (parts.length === 1 && parts[0].type !== 'text') return parts[0].value;
  return value;
}

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const inlineMath = (latex: string) => `<span data-type="inline-math" data-latex="${escapeHtml(latex)}"></span>`;
const blockMath = (latex: string) => `<div data-type="block-math" data-latex="${escapeHtml(latex)}"></div>`;

const PH = '\u0000';

/** Protege os trechos matemáticos de uma linha com marcadores, para o Markdown não mexer neles. */
function protect(line: string, spans: string[]): string {
  return splitMath(line)
    .map((p) => {
      if (p.type === 'text') return p.value;
      spans.push(inlineMath(p.value)); // $$...$$ no meio de um parágrafo vira fórmula na linha
      return `${PH}${spans.length - 1}${PH}`;
    })
    .join('');
}

function inline(protectedText: string, spans: string[]): string {
  let s = escapeHtml(protectedText);
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(?<![*\w])\*(?![\s*])([^*\n]+?)(?<![\s*])\*(?![*\w])/g, '<em>$1</em>');
  s = s.replace(/==(?!\s)([^=\n]+?)(?<!\s)==/g, '<mark>$1</mark>');
  return s.replace(new RegExp(`${PH}(\\d+)${PH}`, 'g'), (_, i) => spans[Number(i)] ?? '');
}

const reHeading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const reBullet = /^\s*[-*•–]\s+(.*)$/;
const reOrdered = /^\s*\d{1,3}[.)]\s+(.*)$/;
const reQuote = /^\s*>\s?(.*)$/;
const reTableRow = /^\s*\|.*\|\s*$/;
const reTableSep = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const reFence = /^\s*```/;

export type PasteStrength = 'none' | 'weak' | 'strong';

/**
 * "strong": há fórmula com delimitador, **negrito**, ==destaque==, título # ou tabela Markdown — converte sempre.
 * "weak": só listas/citações — converte apenas quando a área de transferência não traz HTML próprio.
 */
export function pasteStrength(text: string): PasteStrength {
  if (!text.trim()) return 'none';
  if (splitMath(text).some((p) => p.type !== 'text')) return 'strong';
  const lines = text.split(/\r?\n/);
  if (lines.some((l) => reHeading.test(l))) return 'strong';
  if (/\*\*(?!\s)[^*\n]+?(?<!\s)\*\*/.test(text) || /==(?!\s)[^=\n]+?(?<!\s)==/.test(text)) return 'strong';
  for (let i = 0; i < lines.length - 1; i++) if (reTableRow.test(lines[i]) && reTableSep.test(lines[i + 1])) return 'strong';
  if (lines.some((l) => reBullet.test(l) || reOrdered.test(l) || reQuote.test(l))) return 'weak';
  return 'none';
}

function splitRow(row: string): string[] {
  const t = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return t.split('|').map((c) => c.trim());
}

/** Markdown + LaTeX → HTML do editor. */
export function richTextToHtml(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;

  const para: string[] = [];
  const flushPara = () => {
    if (!para.length) return;
    const spans: string[] = [];
    html.push(`<p>${para.map((l) => inline(protect(l, spans), spans)).join('<br>')}</p>`);
    para.length = 0;
  };

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) { flushPara(); i++; continue; }

    // bloco de código
    if (reFence.test(line)) {
      flushPara();
      const code: string[] = [];
      i++;
      while (i < lines.length && !reFence.test(lines[i])) code.push(lines[i++]);
      i++;
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    // fórmula em bloco: $$ ... $$ ou \[ ... \] (em uma ou várias linhas), sozinha no parágrafo
    const open = line.trim().startsWith('$$') ? '$$' : line.trim().startsWith('\\[') ? '\\[' : null;
    if (open) {
      const close = open === '$$' ? '$$' : '\\]';
      let buf = line.trim().slice(2);
      let j = i;
      let closed = buf.includes(close) && buf.lastIndexOf(close) >= 0;
      while (!closed && j + 1 < lines.length && j - i < 40) { j++; buf += `\n${lines[j]}`; closed = lines[j].includes(close); }
      if (closed) {
        const end = buf.lastIndexOf(close);
        const latex = buf.slice(0, end).trim();
        const rest = buf.slice(end + close.length).trim();
        if (latex && !rest) { flushPara(); html.push(blockMath(latex)); i = j + 1; continue; }
      }
    }

    const h = reHeading.exec(line);
    if (h) {
      flushPara();
      const level = Math.min(Math.max(h[1].length, 2), 3); // # e ## → título; ### ou mais → subtítulo
      const spans: string[] = [];
      html.push(`<h${level}>${inline(protect(h[2], spans), spans)}</h${level}>`);
      i++;
      continue;
    }

    // tabela Markdown
    if (reTableRow.test(line) && i + 1 < lines.length && reTableSep.test(lines[i + 1])) {
      flushPara();
      const rows: string[] = [line];
      let j = i + 2;
      while (j < lines.length && reTableRow.test(lines[j])) rows.push(lines[j++]);
      const body = rows.map((r, idx) => {
        const spans: string[] = [];
        const cells = splitRow(protect(r, spans));
        return `<tr>${cells.map((c) => `<${idx === 0 ? 'th' : 'td'}><p>${inline(c, spans)}</p></${idx === 0 ? 'th' : 'td'}>`).join('')}</tr>`;
      });
      html.push(`<table><tbody>${body.join('')}</tbody></table>`);
      i = j;
      continue;
    }

    // listas (planas)
    const listKind = reBullet.test(line) ? 'ul' : reOrdered.test(line) ? 'ol' : null;
    if (listKind) {
      flushPara();
      const re = listKind === 'ul' ? reBullet : reOrdered;
      const items: string[] = [];
      while (i < lines.length) {
        const m = re.exec(lines[i]);
        if (m) { items.push(m[1]); i++; continue; }
        // linha indentada logo após um item continua o item
        if (items.length && /^\s{2,}\S/.test(lines[i]) && !reBullet.test(lines[i]) && !reOrdered.test(lines[i])) { items[items.length - 1] += ` ${lines[i].trim()}`; i++; continue; }
        break;
      }
      const spans: string[] = [];
      html.push(`<${listKind}>${items.map((t) => `<li><p>${inline(protect(t, spans), spans)}</p></li>`).join('')}</${listKind}>`);
      continue;
    }

    // citação
    if (reQuote.test(line)) {
      flushPara();
      const q: string[] = [];
      while (i < lines.length && reQuote.test(lines[i])) q.push(reQuote.exec(lines[i])![1]), i++;
      const spans: string[] = [];
      html.push(`<blockquote><p>${q.map((l) => inline(protect(l, spans), spans)).join('<br>')}</p></blockquote>`);
      continue;
    }

    para.push(line);
    i++;
  }
  flushPara();
  return html.join('');
}
