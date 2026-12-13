// Motor do caderno digital: modelo vetorial (traços, formas, textos, imagens), geometria e renderização em Canvas 2D.
// As funções de geometria são puras (testáveis); a renderização só usa a API de Canvas recebida.

export const PAGE_W = 1200;
export const PAGE_H = 1600;
export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export type Paper = 'BLANK' | 'LINED' | 'GRID' | 'DOTS';
export const PAPERS: { value: Paper; label: string }[] = [
  { value: 'BLANK', label: 'Branco' },
  { value: 'LINED', label: 'Pautado' },
  { value: 'GRID', label: 'Quadriculado' },
  { value: 'DOTS', label: 'Pontilhado' },
];

export type StrokeEl = { id: string; t: 's'; k: 'pen' | 'hl'; c: string; w: number; o: number; p: number[] };
export type ShapeKind = 'rect' | 'ellipse' | 'tri' | 'line' | 'arrow';
export type ShapeEl = { id: string; t: 'shape'; k: ShapeKind; c: string; w: number; o: number; x1: number; y1: number; x2: number; y2: number };
export type TextEl = { id: string; t: 'text'; x: number; y: number; text: string; c: string; s: number };
export type ImageEl = { id: string; t: 'img'; x: number; y: number; w: number; h: number; src: string };
export type El = StrokeEl | ShapeEl | TextEl | ImageEl;
export type BBox = { x1: number; y1: number; x2: number; y2: number };

let counter = 0;
export const uid = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function parsePage(data: string): El[] {
  if (!data) return [];
  try {
    const els = (JSON.parse(data) as { els?: unknown }).els;
    return Array.isArray(els) ? (els as El[]) : [];
  } catch {
    return [];
  }
}
export const serializePage = (els: El[]) => JSON.stringify({ v: 1, els });

// ---------- Texto ----------
let mctx: CanvasRenderingContext2D | null = null;
function measure(text: string, size: number) {
  const lines = text.split('\n');
  let w = 0;
  if (typeof document !== 'undefined') {
    mctx ??= document.createElement('canvas').getContext('2d');
    if (mctx) {
      mctx.font = `${size}px ${FONT}`;
      for (const l of lines) w = Math.max(w, mctx.measureText(l).width);
    }
  } else for (const l of lines) w = Math.max(w, l.length * size * 0.55);
  return { w: Math.max(w, size * 0.5), h: lines.length * size * 1.3, lines };
}

// ---------- BBox ----------
const bboxCache = new WeakMap<El, BBox>();
export function bbox(el: El): BBox {
  const hit = bboxCache.get(el);
  if (hit) return hit;
  let b: BBox;
  if (el.t === 's') {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let i = 0; i < el.p.length; i += 2) { x1 = Math.min(x1, el.p[i]); x2 = Math.max(x2, el.p[i]); y1 = Math.min(y1, el.p[i + 1]); y2 = Math.max(y2, el.p[i + 1]); }
    const h = el.w / 2;
    b = { x1: x1 - h, y1: y1 - h, x2: x2 + h, y2: y2 + h };
  } else if (el.t === 'shape') {
    const h = el.w / 2;
    b = { x1: Math.min(el.x1, el.x2) - h, y1: Math.min(el.y1, el.y2) - h, x2: Math.max(el.x1, el.x2) + h, y2: Math.max(el.y1, el.y2) + h };
  } else if (el.t === 'text') {
    const m = measure(el.text, el.s);
    b = { x1: el.x, y1: el.y, x2: el.x + m.w, y2: el.y + m.h };
  } else b = { x1: el.x, y1: el.y, x2: el.x + el.w, y2: el.y + el.h };
  bboxCache.set(el, b);
  return b;
}

const inBox = (b: BBox, x: number, y: number, t = 0) => x >= b.x1 - t && x <= b.x2 + t && y >= b.y1 - t && y <= b.y2 + t;
const boxesOverlap = (a: BBox, b: BBox, t = 0) => a.x1 - t <= b.x2 && a.x2 + t >= b.x1 && a.y1 - t <= b.y2 && a.y2 + t >= b.y1;

export function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function shapeSegments(el: ShapeEl): [number, number, number, number][] {
  const { x1, y1, x2, y2 } = el;
  if (el.k === 'line' || el.k === 'arrow') return [[x1, y1, x2, y2]];
  if (el.k === 'tri') return [[(x1 + x2) / 2, y1, x2, y2], [x2, y2, x1, y2], [x1, y2, (x1 + x2) / 2, y1]];
  if (el.k === 'rect') return [[x1, y1, x2, y1], [x2, y1, x2, y2], [x2, y2, x1, y2], [x1, y2, x1, y1]];
  // elipse: aproximada por 48 segmentos
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, b = ((i + 1) / 48) * Math.PI * 2;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a), cx + rx * Math.cos(b), cy + ry * Math.sin(b)]);
  }
  return out;
}

/** O ponto (x,y) toca o elemento, com tolerância `tol` (em unidades da página)? */
export function hitTest(el: El, x: number, y: number, tol: number): boolean {
  const b = bbox(el);
  if (!inBox(b, x, y, tol)) return false;
  if (el.t === 'text' || el.t === 'img') return true;
  if (el.t === 'shape') return shapeSegments(el).some(([a, b2, c, d]) => distToSeg(x, y, a, b2, c, d) <= tol + el.w / 2);
  const p = el.p;
  if (p.length === 2) return Math.hypot(x - p[0], y - p[1]) <= tol + el.w / 2;
  for (let i = 0; i < p.length - 2; i += 2) if (distToSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= tol + el.w / 2) return true;
  return false;
}

/** O elemento (não-traço) é tocado pelo segmento a→b da borracha de raio r? */
function hitBySegment(el: El, ax: number, ay: number, bx: number, by: number, r: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(4, r / 2)));
  for (let i = 0; i <= n; i++) if (hitTest(el, ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, r)) return true;
  return false;
}

// ---------- Transformações ----------
export function moveEl<T extends El>(el: T, dx: number, dy: number): T {
  if (el.t === 's') return { ...el, p: el.p.map((v, i) => v + (i % 2 ? dy : dx)) } as T;
  if (el.t === 'shape') return { ...el, x1: el.x1 + dx, x2: el.x2 + dx, y1: el.y1 + dy, y2: el.y2 + dy } as T;
  return { ...el, x: el.x + dx, y: el.y + dy } as T;
}

/** Escala em torno do ponto (ox,oy). Textos, imagens e traços mantêm a proporção; formas aceitam escala livre. */
export function scaleEl<T extends El>(el: T, ox: number, oy: number, sx: number, sy: number): T {
  if (el.t === 's') return { ...el, p: el.p.map((v, i) => (i % 2 ? oy + (v - oy) * sy : ox + (v - ox) * sx)) } as T;
  if (el.t === 'shape') return { ...el, x1: ox + (el.x1 - ox) * sx, x2: ox + (el.x2 - ox) * sx, y1: oy + (el.y1 - oy) * sy, y2: oy + (el.y2 - oy) * sy } as T;
  if (el.t === 'text') return { ...el, x: ox + (el.x - ox) * sx, y: oy + (el.y - oy) * sy, s: Math.max(6, el.s * sy) } as T;
  return { ...el, x: ox + (el.x - ox) * sx, y: oy + (el.y - oy) * sy, w: Math.max(8, el.w * sx), h: Math.max(8, el.h * sy) } as T;
}
export const keepsAspect = (el: El) => el.t !== 'shape';

// ---------- Borracha ----------
function densify(p: number[], maxStep: number): number[] {
  const out: number[] = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / maxStep);
    for (let k = 1; k <= n; k++) out.push(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
  }
  return out;
}

/** Apaga a parte do traço tocada pelo segmento a→b (raio r). Retorna null se nada foi tocado; senão os pedaços restantes. */
export function eraseStroke(el: StrokeEl, ax: number, ay: number, bx: number, by: number, r: number): StrokeEl[] | null {
  const reach = r + el.w / 2;
  if (!boxesOverlap(bbox(el), { x1: Math.min(ax, bx), y1: Math.min(ay, by), x2: Math.max(ax, bx), y2: Math.max(ay, by) }, reach)) return null;
  const dense = densify(el.p, Math.max(1.5, Math.min(4, reach / 3)));
  const pieces: number[][] = [];
  let cur: number[] = [];
  let touched = false;
  for (let i = 0; i < dense.length; i += 2) {
    if (distToSeg(dense[i], dense[i + 1], ax, ay, bx, by) <= reach) {
      touched = true;
      if (cur.length >= 4) pieces.push(cur);
      cur = [];
    } else cur.push(dense[i], dense[i + 1]);
  }
  if (!touched) return null;
  if (cur.length >= 4) pieces.push(cur);
  return pieces.map((p) => ({ ...el, id: uid(), p }));
}

/** Aplica a borracha ao conjunto de elementos. Retorna o mesmo array se nada mudou. */
export function eraseAt(els: El[], ax: number, ay: number, bx: number, by: number, r: number): El[] {
  let changed = false;
  const out: El[] = [];
  for (const el of els) {
    if (el.t === 's') {
      const res = eraseStroke(el, ax, ay, bx, by, r);
      if (res) { changed = true; out.push(...res); } else out.push(el);
    } else if (boxesOverlap(bbox(el), { x1: Math.min(ax, bx), y1: Math.min(ay, by), x2: Math.max(ax, bx), y2: Math.max(ay, by) }, r) && hitBySegment(el, ax, ay, bx, by, r)) {
      changed = true; // formas, textos e imagens são removidos por inteiro
    } else out.push(el);
  }
  return changed ? out : els;
}

// ---------- Histórico (desfazer/refazer) ----------
export type History = { undo: El[][]; redo: El[][] };
export const HISTORY_LIMIT = 100;
export const newHistory = (): History => ({ undo: [], redo: [] });
export function pushHistory(h: History, prev: El[]) {
  h.undo.push(prev);
  if (h.undo.length > HISTORY_LIMIT) h.undo.shift();
  h.redo = [];
}
export function undoStep(h: History, current: El[]): El[] | null {
  const prev = h.undo.pop();
  if (!prev) return null;
  h.redo.push(current);
  return prev;
}
export function redoStep(h: History, current: El[]): El[] | null {
  const next = h.redo.pop();
  if (!next) return null;
  h.undo.push(current);
  return next;
}

// ---------- Renderização ----------
const images = new Map<string, HTMLImageElement>();
export function getImage(src: string, onLoad: () => void): HTMLImageElement | null {
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.onload = onLoad;
    img.src = src;
    images.set(src, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

export function drawPaper(ctx: CanvasRenderingContext2D, paper: Paper) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  if (paper === 'LINED') {
    ctx.strokeStyle = '#bfd3f2';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let y = 120; y < PAGE_H; y += 44) { ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); }
    ctx.stroke();
    ctx.strokeStyle = '#f2b8b8';
    ctx.beginPath(); ctx.moveTo(110, 0); ctx.lineTo(110, PAGE_H); ctx.stroke();
  } else if (paper === 'GRID') {
    ctx.strokeStyle = '#d9e2ef';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let x = 0; x <= PAGE_W; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, PAGE_H); }
    for (let y = 0; y <= PAGE_H; y += 40) { ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); }
    ctx.stroke();
  } else if (paper === 'DOTS') {
    ctx.fillStyle = '#9aa7b8';
    for (let x = 40; x < PAGE_W; x += 40) for (let y = 40; y < PAGE_H; y += 40) { ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill(); }
  }
}

function strokePath(ctx: CanvasRenderingContext2D, p: number[]) {
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  if (p.length === 4) ctx.lineTo(p[2], p[3]);
  else {
    // curva suave: quadráticas pelos pontos médios
    for (let i = 2; i < p.length - 2; i += 2) ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  }
}

export function drawEl(ctx: CanvasRenderingContext2D, el: El, onImageLoad: () => void) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (el.t === 's') {
    ctx.globalAlpha = el.o;
    ctx.strokeStyle = el.c;
    ctx.fillStyle = el.c;
    ctx.lineWidth = el.w;
    if (el.k === 'hl') ctx.lineCap = 'butt';
    if (el.p.length < 4 || (el.p.length === 4 && el.p[0] === el.p[2] && el.p[1] === el.p[3])) {
      ctx.beginPath(); ctx.arc(el.p[0], el.p[1], el.w / 2, 0, Math.PI * 2); ctx.fill();
    } else { strokePath(ctx, el.p); ctx.stroke(); }
  } else if (el.t === 'shape') {
    ctx.globalAlpha = el.o;
    ctx.strokeStyle = el.c;
    ctx.fillStyle = el.c;
    ctx.lineWidth = el.w;
    const { x1, y1, x2, y2 } = el;
    ctx.beginPath();
    if (el.k === 'rect') ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    else if (el.k === 'ellipse') ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.max(0.5, Math.abs(x2 - x1) / 2), Math.max(0.5, Math.abs(y2 - y1) / 2), 0, 0, Math.PI * 2);
    else if (el.k === 'tri') { ctx.moveTo((x1 + x2) / 2, y1); ctx.lineTo(x2, y2); ctx.lineTo(x1, y2); ctx.closePath(); }
    else { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
    ctx.stroke();
    if (el.k === 'arrow') {
      const ang = Math.atan2(y2 - y1, x2 - x1), head = Math.max(12, el.w * 4.5);
      ctx.beginPath();
      ctx.moveTo(x2, y2); ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
      ctx.moveTo(x2, y2); ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
      ctx.stroke();
    }
  } else if (el.t === 'text') {
    ctx.fillStyle = el.c;
    ctx.font = `${el.s}px ${FONT}`;
    ctx.textBaseline = 'top';
    el.text.split('\n').forEach((l, i) => ctx.fillText(l, el.x, el.y + i * el.s * 1.3));
  } else {
    const img = getImage(el.src, onImageLoad);
    if (img) ctx.drawImage(img, el.x, el.y, el.w, el.h);
    else { ctx.fillStyle = '#e5e7eb'; ctx.fillRect(el.x, el.y, el.w, el.h); }
  }
  ctx.restore();
}

/** Realces ficam por baixo da escrita, como um marca-texto de verdade, preservando a legibilidade. */
export function drawElements(ctx: CanvasRenderingContext2D, els: El[], onImageLoad: () => void) {
  for (const el of els) if (el.t === 's' && el.k === 'hl') drawEl(ctx, el, onImageLoad);
  for (const el of els) if (!(el.t === 's' && el.k === 'hl')) drawEl(ctx, el, onImageLoad);
}

export function renderThumb(canvas: HTMLCanvasElement, els: El[], paper: Paper, onImageLoad: () => void) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const k = canvas.width / PAGE_W;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawPaper(ctx, paper);
  drawElements(ctx, els, onImageLoad);
}

// ---------- Visão (zoom / deslocamento) ----------
export type View = { zoom: number; ox: number; oy: number };
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;

/** Mantém a página visível: centraliza quando cabe na área, senão limita o deslocamento com uma pequena margem. */
export function clampView(v: View, vw: number, vh: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom));
  const fit = (off: number, page: number, size: number) => {
    const visible = size / zoom;
    const margin = 48 / zoom;
    if (page <= visible - margin * 2) return (page - visible) / 2;
    return Math.min(page - visible + margin, Math.max(-margin, off));
  };
  return { zoom, ox: fit(v.ox, PAGE_W, vw), oy: fit(v.oy, PAGE_H, vh) };
}

export const fitWidthView = (vw: number, vh: number): View => {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, (vw - 32) / PAGE_W));
  return clampView({ zoom, ox: (PAGE_W - vw / zoom) / 2, oy: -16 / zoom }, vw, vh);
};

/** Zoom mantendo fixo o ponto da página sob (sx, sy) em coordenadas de tela. */
export function zoomAt(v: View, sx: number, sy: number, factor: number, vw: number, vh: number): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
  const px = v.ox + sx / v.zoom, py = v.oy + sy / v.zoom;
  return clampView({ zoom, ox: px - sx / zoom, oy: py - sy / zoom }, vw, vh);
}
