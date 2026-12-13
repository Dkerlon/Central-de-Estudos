import { describe, expect, it } from 'vitest';
import {
  bbox, clampView, eraseAt, eraseStroke, fitWidthView, hitTest, moveEl, newHistory, PAGE_H, PAGE_W, parsePage, pushHistory, redoStep, scaleEl, serializePage, undoStep, zoomAt,
  type El, type ShapeEl, type StrokeEl,
} from '@/lib/notebook-engine';

const line = (x1: number, y1: number, x2: number, y2: number, w = 4): StrokeEl => ({ id: 's1', t: 's', k: 'pen', c: '#000', w, o: 1, p: [x1, y1, x2, y2] });
const rect: ShapeEl = { id: 'r1', t: 'shape', k: 'rect', c: '#000', w: 2, o: 1, x1: 100, y1: 100, x2: 200, y2: 180 };

describe('caderno: serialização', () => {
  it('ida e volta preserva os elementos; dado inválido vira página vazia', () => {
    const els: El[] = [line(0, 0, 50, 50), rect, { id: 't', t: 'text', x: 5, y: 5, text: 'x ≈ 6,17', c: '#111', s: 28 }];
    expect(parsePage(serializePage(els))).toEqual(els);
    expect(parsePage('')).toEqual([]);
    expect(parsePage('{quebrado')).toEqual([]);
    expect(parsePage('{"v":1}')).toEqual([]);
  });
});

describe('caderno: geometria', () => {
  it('bbox considera a espessura do traço', () => {
    expect(bbox(line(10, 10, 30, 20, 4))).toEqual({ x1: 8, y1: 8, x2: 32, y2: 22 });
  });
  it('hitTest em traço, forma (só contorno) e fora', () => {
    expect(hitTest(line(0, 0, 100, 0), 50, 3, 4)).toBe(true);
    expect(hitTest(line(0, 0, 100, 0), 50, 30, 4)).toBe(false);
    expect(hitTest(rect, 100, 140, 4)).toBe(true); // na borda
    expect(hitTest(rect, 150, 140, 4)).toBe(false); // dentro, longe do contorno
  });
  it('mover e escalar não alteram o original (imutável)', () => {
    const s = line(10, 10, 20, 20);
    const m = moveEl(s, 5, -5);
    expect(m.p).toEqual([15, 5, 25, 15]);
    expect(s.p).toEqual([10, 10, 20, 20]);
    const sc = scaleEl(rect, 100, 100, 2, 0.5);
    expect([sc.x2, sc.y2]).toEqual([300, 140]);
  });
});

describe('caderno: borracha', () => {
  const long = (): StrokeEl => ({ id: 'L', t: 's', k: 'pen', c: '#000', w: 3, o: 1, p: [0, 100, 400, 100] });
  it('apaga só a parte tocada e divide o traço em dois pedaços', () => {
    const out = eraseStroke(long(), 200, 100, 200, 100, 10)!;
    expect(out).toHaveLength(2);
    const [a, b] = out;
    expect(Math.max(...a.p.filter((_, i) => i % 2 === 0))).toBeLessThan(195);
    expect(Math.min(...b.p.filter((_, i) => i % 2 === 0))).toBeGreaterThan(205);
    expect(out.every((p) => p.c === '#000' && p.w === 3)).toBe(true);
  });
  it('um movimento rápido que "pula" os pontos esparsos ainda apaga (densificação)', () => {
    const out = eraseStroke(long(), 150, 80, 250, 120, 12)!;
    expect(out).not.toBeNull();
    const xs = out.flatMap((s) => s.p.filter((_, i) => i % 2 === 0));
    expect(xs.some((x) => x > 190 && x < 210)).toBe(false);
  });
  it('não toca em traços distantes e devolve o mesmo array', () => {
    const els = [long()];
    expect(eraseAt(els, 200, 300, 200, 300, 10)).toBe(els);
  });
  it('formas e textos tocados saem por inteiro', () => {
    const els: El[] = [rect, long()];
    const out = eraseAt(els, 100, 140, 100, 140, 8);
    expect(out.find((e) => e.id === 'r1')).toBeUndefined();
    expect(out.some((e) => e.t === 's')).toBe(true);
  });
  it('borracha cobrindo o traço inteiro remove tudo', () => {
    expect(eraseAt([long()], -10, 100, 410, 100, 20)).toHaveLength(0);
  });
});

describe('caderno: desfazer/refazer', () => {
  it('desfaz e refaz em ordem; nova ação limpa o refazer', () => {
    const h = newHistory();
    const a: El[] = [], b: El[] = [line(0, 0, 1, 1)], c: El[] = [line(0, 0, 1, 1), rect];
    pushHistory(h, a); pushHistory(h, b);
    expect(undoStep(h, c)).toBe(b);
    expect(undoStep(h, b)).toBe(a);
    expect(undoStep(h, a)).toBeNull();
    expect(redoStep(h, a)).toBe(b);
    pushHistory(h, b);
    expect(redoStep(h, c)).toBeNull();
  });
  it('limita o histórico a 100 passos', () => {
    const h = newHistory();
    for (let i = 0; i < 150; i++) pushHistory(h, []);
    expect(h.undo).toHaveLength(100);
  });
});

describe('caderno: zoom e visão', () => {
  it('fit centraliza a folha e respeita limites de zoom', () => {
    const v = fitWidthView(800, 600);
    expect(v.zoom).toBeCloseTo((800 - 32) / PAGE_W, 5);
    expect(v.ox).toBeLessThan(0); // centralizada
    expect(clampView({ zoom: 99, ox: 0, oy: 0 }, 800, 600).zoom).toBe(4);
    expect(clampView({ zoom: 0.01, ox: 0, oy: 0 }, 800, 600).zoom).toBe(0.25);
  });
  it('zoom mantém fixo o ponto sob o cursor', () => {
    const v0 = clampView({ zoom: 1, ox: 100, oy: 200 }, 800, 600);
    const sx = 300, sy = 250;
    const before = { x: v0.ox + sx / v0.zoom, y: v0.oy + sy / v0.zoom };
    const v1 = zoomAt(v0, sx, sy, 2, 800, 600);
    expect(v1.zoom).toBe(2);
    expect(v1.ox + sx / v1.zoom).toBeCloseTo(before.x, 5);
    expect(v1.oy + sy / v1.zoom).toBeCloseTo(before.y, 5);
  });
  it('não deixa a folha sair da área visível', () => {
    const v = clampView({ zoom: 1, ox: 99999, oy: 99999 }, 800, 600);
    expect(v.ox).toBeLessThan(PAGE_W);
    expect(v.oy).toBeLessThan(PAGE_H);
    expect(v.ox + 800 / v.zoom).toBeGreaterThan(PAGE_W - 1);
  });
});
