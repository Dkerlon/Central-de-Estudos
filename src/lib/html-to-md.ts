/**
 * HTML do editor (Tiptap) → Markdown + LaTeX, o inverso de `richTextToHtml`.
 * Usado para mostrar ao Claude o texto da aula com a estrutura (títulos, listas, tabelas, fórmulas) preservada.
 * Função pura (sem DOM) para poder rodar no servidor e nos testes.
 */
const unesc = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const PH = '\u0000';

export function htmlToMarkdown(html: string | null | undefined): string {
  if (!html) return '';
  const math: string[] = [];
  const hold = (md: string) => `${PH}${math.push(md) - 1}${PH}`;
  let s = html.replace(/\r?\n/g, ' ');

  // fórmulas: protegidas para os passos seguintes não mexerem no LaTeX
  s = s.replace(/<(span|div)\b([^>]*)>[\s\S]*?<\/\1>/g, (m, _t: string, attrs: string) => {
    const kind = /data-type="(inline|block)-math"/.exec(attrs)?.[1];
    if (!kind) return m;
    const latex = unesc(/data-latex="([^"]*)"/.exec(attrs)?.[1] ?? '').trim();
    if (!latex) return '';
    return kind === 'block' ? `\n\n${hold(`$$${latex}$$`)}\n\n` : hold(`$${latex}$`);
  });

  // blocos de código
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/g, (_, c: string) => `\n\n${hold(`\`\`\`\n${unesc(c.replace(/<[^>]+>/g, ''))}\n\`\`\``)}\n\n`);

  // inline
  s = s
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/g, '**$2**')
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/g, '*$2*')
    .replace(/<mark\b[^>]*>([\s\S]*?)<\/mark>/g, '==$1==')
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/g, '`$1`')
    .replace(/<br\s*\/?>/g, '\n');

  const flat = (x: string) => x.replace(/<\/p>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

  // tabelas
  s = s.replace(/<table[^>]*>([\s\S]*?)<\/table>/g, (_, t: string) => {
    const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/g)].map((c) => flat(c[1]).replace(/\|/g, '\\|')));
    if (!rows.length || !rows[0].length) return '';
    const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
    return `\n\n${[line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n')}\n\n`;
  });

  // títulos
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g, (_, n: string, c: string) => `\n\n${Number(n) <= 2 ? '##' : '###'} ${flat(c)}\n\n`);

  // listas (itens aninhados são achatados)
  s = s.replace(/<(ul|ol)[^>]*>([\s\S]*?)<\/\1>/g, (_, kind: string, inner: string) => {
    const items = [...inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => flat(m[1])).filter(Boolean);
    return `\n\n${items.map((t, i) => (kind === 'ol' ? `${i + 1}. ${t}` : `- ${t}`)).join('\n')}\n\n`;
  });

  // citações e parágrafos
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/g, (_, c: string) => `\n\n${c.replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '').trim().split('\n').map((l) => `> ${l.trim()}`).join('\n')}\n\n`);
  s = s.replace(/<\/p>|<\/div>/g, '\n\n').replace(/<[^>]+>/g, '');

  s = unesc(s)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s.replace(new RegExp(`${PH}(\\d+)${PH}`, 'g'), (_, i: string) => math[Number(i)] ?? '');
}
