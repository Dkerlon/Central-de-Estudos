import { describe, expect, it } from 'vitest';
import { hasMath, pasteStrength, richTextToHtml, splitMath, unwrapLatex } from '@/lib/rich-text';

describe('splitMath', () => {
  it('reconhece $, $$, \\( \\) e \\[ \\]', () => {
    expect(splitMath('a $x^2$ b').map((p) => p.type)).toEqual(['text', 'inline', 'text']);
    expect(splitMath('$$\\frac{a}{b}$$')).toEqual([{ type: 'block', value: '\\frac{a}{b}' }]);
    expect(splitMath('\\(x\\) e \\[y\\]').map((p) => p.type)).toEqual(['inline', 'text', 'block']);
  });
  it('não confunde dinheiro com fórmula', () => {
    expect(hasMath('R$ 5 e R$ 10')).toBe(false);
    expect(hasMath('custa $5 ou $10')).toBe(false);
  });
});

describe('unwrapLatex', () => {
  it('remove delimitadores do valor inteiro', () => {
    expect(unwrapLatex('$$\\sqrt{2}$$')).toBe('\\sqrt{2}');
    expect(unwrapLatex('\\[x+1\\]')).toBe('x+1');
    expect(unwrapLatex('\\frac{a}{b}')).toBe('\\frac{a}{b}');
  });
});

describe('richTextToHtml', () => {
  it('converte a resolução de exemplo', () => {
    const html = richTextToHtml('## Resolução\n\nSeja $N = 5a + 3$ com **resto** 3.\n\n$$\na = \\dfrac{7b+3}{5}\n$$\n\n- $b=0$: não ✗\n- $b=1$: ✓\n\n| Alt | Resto |\n|---|---|\n| 13 | $6$ |');
    expect(html).toContain('<h2>Resolução</h2>');
    expect(html).toContain('<span data-type="inline-math" data-latex="N = 5a + 3"></span>');
    expect(html).toContain('<strong>resto</strong>');
    expect(html).toContain('<div data-type="block-math" data-latex="a = \\dfrac{7b+3}{5}"></div>');
    expect(html).toContain('<ul><li><p><span data-type="inline-math" data-latex="b=0">');
    expect(html).toContain('<table><tbody><tr><th><p>Alt</p></th>');
    expect(html).toContain('<td><p><span data-type="inline-math" data-latex="6">');
  });
  it('protege | dentro de fórmula na tabela e escapa HTML', () => {
    expect(richTextToHtml('| a | b |\n|---|---|\n| $|x|$ | <b> |')).toContain('data-latex="|x|"');
    expect(richTextToHtml('1 < 2 & **x**')).toBe('<p>1 &lt; 2 &amp; <strong>x</strong></p>');
  });
  it('detecta quando converter', () => {
    expect(pasteStrength('texto simples')).toBe('none');
    expect(pasteStrength('use $x$')).toBe('strong');
    expect(pasteStrength('- a\n- b')).toBe('weak');
  });
});
