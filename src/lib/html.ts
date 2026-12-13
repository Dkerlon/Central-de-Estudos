/** Extrai texto simples de HTML do editor (para busca, prévias e contagens). */
export function stripHtml(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<(span|div)[^>]*data-latex="([^"]*)"[^>]*>[^<]*<\/\1>/g, ' $2 ')
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/div|\/tr)\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function excerpt(html: string | null | undefined, max = 140): string {
  const t = stripHtml(html);
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}
