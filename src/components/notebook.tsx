'use client';
import * as React from 'react';
import {
  ChevronLeft, ChevronRight, Eraser, Hand, Highlighter, ImagePlus, LayoutGrid, Maximize, Maximize2, Minimize2, MousePointer2, Pencil, Plus, Redo2, Shapes, Trash2, Type, Undo2, ZoomIn, ZoomOut,
  Circle as CircleIcon, Minus, MoveUpRight, Square, Triangle,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, uploadImage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button, Select, Skeleton, Spinner, useConfirm } from '@/components/ui';
import {
  bbox, clampView, drawEl, drawElements, drawPaper, eraseAt, fitWidthView, hitTest, keepsAspect, moveEl, newHistory, PAGE_H, PAGE_W, PAPERS, parsePage, pushHistory, redoStep, renderThumb, scaleEl, serializePage,
  uid, undoStep, zoomAt, type El, type History, type Paper, type ShapeEl, type ShapeKind, type StrokeEl, type View,
} from '@/lib/notebook-engine';

export type NbStatus = 'saved' | 'dirty' | 'saving' | 'error';
type Tool = 'select' | 'hand' | 'pen' | 'hl' | 'eraser' | 'text' | 'shape';
type PageState = { id: string; paper: Paper; els: El[] };
type ServerPage = { id: string; position: number; paper: string; data: string };
type Style = { c: string; w: number; o: number };
type TextEd = { id: string | null; x: number; y: number; text: string; c: string; s: number };
type Drag =
  | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { kind: 'stroke'; el: StrokeEl }
  | { kind: 'shape'; el: ShapeEl }
  | { kind: 'erase'; last: { x: number; y: number }; start: El[] }
  | { kind: 'move'; id: string; orig: El; x0: number; y0: number; start: El[] }
  | { kind: 'resize'; id: string; orig: El; ox: number; oy: number; hx: number; hy: number; start: El[] };

const INK = ['#111827', '#dc2626', '#2563eb', '#059669', '#d97706', '#7c3aed'];
const HL_COLORS = ['#facc15', '#4ade80', '#f472b6', '#38bdf8', '#fb923c'];
const WIDTHS: Record<'pen' | 'hl' | 'shape', number[]> = { pen: [1.5, 3, 5, 9], hl: [12, 18, 28], shape: [2, 3, 5, 8] };
const SHAPES: { k: ShapeKind; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { k: 'rect', label: 'Retângulo', icon: Square }, { k: 'ellipse', label: 'Elipse', icon: CircleIcon }, { k: 'tri', label: 'Triângulo', icon: Triangle },
  { k: 'line', label: 'Reta', icon: Minus }, { k: 'arrow', label: 'Seta', icon: MoveUpRight },
];
const TOOL_KEYS: Record<string, Tool> = { v: 'select', m: 'hand', p: 'pen', h: 'hl', e: 'eraser', t: 'text', f: 'shape' };
const round1 = (n: number) => Math.round(n * 10) / 10;
const isEditable = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable); };

function ToolBtn({ icon: Icon, label, active, onClick, disabled }: { icon: React.ComponentType<{ className?: string }>; label: string; active?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}
      className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-35', active ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-subtle hover:text-fg')}>
      <Icon className="h-4 w-4" />
    </button>
  );
}

function Thumb({ page, active, index, onClick }: { page: PageState; active: boolean; index: number; onClick: () => void }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => renderThumb(c, page.els, page.paper, draw);
    const t = setTimeout(draw, 120);
    return () => clearTimeout(t);
  }, [page.els, page.paper]);
  return (
    <button type="button" onClick={onClick} aria-label={`Ir para a página ${index + 1}`} aria-current={active} className={cn('relative shrink-0 overflow-hidden rounded-md border-2 transition', active ? 'border-primary' : 'border-border hover:border-primary/50')}>
      <canvas ref={ref} width={72} height={96} className="block bg-white" style={{ width: 54, height: 72 }} />
      <span className="absolute right-0.5 bottom-0.5 rounded bg-black/60 px-1 text-[10px] leading-4 text-white">{index + 1}</span>
    </button>
  );
}

export function Notebook({ attemptId, autosaveMs, visible, flushRef, onStatus, wide, onToggleWide }: {
  attemptId: string; autosaveMs: number; visible: boolean; flushRef: React.MutableRefObject<(() => Promise<void>) | null>; onStatus: (s: NbStatus) => void; wide: boolean; onToggleWide: () => void;
}) {
  const confirm = useConfirm();
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  const [loadState, setLoadState] = React.useState<'loading' | 'ready' | 'error'>('loading');
  const [loadErr, setLoadErr] = React.useState('');
  const [status, setStatus] = React.useState<NbStatus>('saved');
  const [tool, setToolState] = React.useState<Tool>('pen');
  const [styles, setStyles] = React.useState<{ pen: Style; hl: Style; shape: Style }>({ pen: { c: INK[0], w: 3, o: 1 }, hl: { c: HL_COLORS[0], w: 18, o: 0.4 }, shape: { c: INK[2], w: 3, o: 1 } });
  const [shapeKind, setShapeKind] = React.useState<ShapeKind>('rect');
  const [txt, setTxt] = React.useState({ c: INK[0], s: 28 });
  const [eraserR, setEraserR] = React.useState(14);
  const [sel, setSelState] = React.useState<string | null>(null);
  const [zoomPct, setZoomPct] = React.useState(100);
  const [thumbs, setThumbs] = React.useState(true);
  const [textEd, setTextEdState] = React.useState<TextEd | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Fonte da verdade fora do React para que gestos (60+ eventos/s) não re-renderizem a árvore.
  const pagesRef = React.useRef<PageState[]>([]);
  const idxRef = React.useRef(0);
  const histRef = React.useRef(new Map<string, History>());
  const viewRef = React.useRef<View>({ zoom: 1, ox: 0, oy: 0 });
  const sizeRef = React.useRef({ w: 0, h: 0, dpr: 1 });
  const toolRef = React.useRef(tool); toolRef.current = tool;
  const stylesRef = React.useRef(styles); stylesRef.current = styles;
  const shapeKindRef = React.useRef(shapeKind); shapeKindRef.current = shapeKind;
  const txtRef = React.useRef(txt); txtRef.current = txt;
  const eraserRef = React.useRef(eraserR); eraserRef.current = eraserR;
  const selRef = React.useRef<string | null>(null);
  const textEdRef = React.useRef<TextEd | null>(null);
  const dragRef = React.useRef<Drag | null>(null);
  const hoverRef = React.useRef<{ x: number; y: number } | null>(null);
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const pinch = React.useRef<{ d0: number; z0: number; px: number; py: number } | null>(null);
  const baseRef = React.useRef<HTMLCanvasElement>(null);
  const liveRef = React.useRef<HTMLCanvasElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const rafRef = React.useRef(0);
  const baseDirty = React.useRef(true);
  const firstFit = React.useRef(true);

  const page = () => pagesRef.current[idxRef.current] as PageState | undefined;
  const hist = (id: string) => { let h = histRef.current.get(id); if (!h) { h = newHistory(); histRef.current.set(id, h); } return h; };
  const setSel = (id: string | null) => { selRef.current = id; setSelState(id); };
  const setTextEd = (v: TextEd | null) => { textEdRef.current = v; setTextEdState(v); };
  const setTool = (t: Tool) => { commitText(); setToolState(t); if (t !== 'select') setSel(null); scheduleDraw(false); };

  // ---------- Renderização ----------
  const scheduleDraw = (base = true) => {
    if (base) baseDirty.current = true;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => { rafRef.current = 0; draw(); });
  };
  const redrawAll = () => scheduleDraw(true);

  function draw() {
    const { w, h, dpr } = sizeRef.current;
    const bc = baseRef.current, lc = liveRef.current, pg = page();
    if (!bc || !lc || !w || !pg) return;
    const v = viewRef.current;
    const k = dpr * v.zoom;
    if (baseDirty.current) {
      baseDirty.current = false;
      const ctx = bc.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#8b909a';
      ctx.fillRect(0, 0, bc.width, bc.height);
      ctx.setTransform(k, 0, 0, k, -v.ox * k, -v.oy * k);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, PAGE_W, PAGE_H); ctx.clip();
      drawPaper(ctx, pg.paper);
      drawElements(ctx, pg.els, redrawAll);
      ctx.restore();
    }
    const ctx = lc.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, lc.width, lc.height);
    ctx.setTransform(k, 0, 0, k, -v.ox * k, -v.oy * k);
    const d = dragRef.current;
    if (d && (d.kind === 'stroke' || d.kind === 'shape')) drawEl(ctx, d.el, redrawAll);
    const selEl = selRef.current ? pg.els.find((e) => e.id === selRef.current) : null;
    if (selEl && toolRef.current === 'select') {
      const b = bbox(selEl), pad = 4 / v.zoom;
      ctx.save();
      ctx.strokeStyle = '#4f46e5'; ctx.lineWidth = 1.5 / v.zoom; ctx.setLineDash([6 / v.zoom, 4 / v.zoom]);
      ctx.strokeRect(b.x1 - pad, b.y1 - pad, b.x2 - b.x1 + pad * 2, b.y2 - b.y1 + pad * 2);
      ctx.setLineDash([]); ctx.fillStyle = '#fff';
      const hs = 10 / v.zoom;
      ctx.fillRect(b.x2 + pad - hs / 2, b.y2 + pad - hs / 2, hs, hs);
      ctx.strokeRect(b.x2 + pad - hs / 2, b.y2 + pad - hs / 2, hs, hs);
      ctx.restore();
    }
    if (toolRef.current === 'eraser' && hoverRef.current) {
      const { x, y } = hoverRef.current;
      ctx.save();
      ctx.lineWidth = 1.5 / v.zoom;
      ctx.beginPath(); ctx.arc(x, y, eraserRef.current, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3 / v.zoom; ctx.stroke();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 1.2 / v.zoom; ctx.stroke();
      ctx.restore();
    }
  }

  const setView = (v: View) => {
    const { w, h } = sizeRef.current;
    const nv = clampView(v, w, h);
    viewRef.current = nv;
    setZoomPct(Math.round(nv.zoom * 100));
    scheduleDraw(true);
  };
  const toPage = (sx: number, sy: number) => ({ x: viewRef.current.ox + sx / viewRef.current.zoom, y: viewRef.current.oy + sy / viewRef.current.zoom });
  const zoomBy = (f: number) => { const { w, h } = sizeRef.current; setView(zoomAt(viewRef.current, w / 2, h / 2, f, w, h)); };
  const fit = () => { const { w, h } = sizeRef.current; setView(fitWidthView(w, h)); };

  // ---------- Edição de elementos / histórico ----------
  const updateEls = (els: El[]) => {
    const pg = page();
    if (!pg) return;
    pagesRef.current[idxRef.current] = { ...pg, els };
    scheduleDraw(true);
  };
  const finalize = (startEls: El[]) => {
    const pg = page();
    if (!pg || pg.els === startEls) return;
    pushHistory(hist(pg.id), startEls);
    queueSave(pg.id, { data: serializePage(pg.els) });
    bump();
  };
  const commit = (els: El[]) => {
    const pg = page();
    if (!pg) return;
    const prev = pg.els;
    updateEls(els);
    finalize(prev);
  };
  const undo = () => {
    commitText();
    const pg = page(); if (!pg) return;
    const els = undoStep(hist(pg.id), pg.els);
    if (!els) return;
    updateEls(els); setSel(null); queueSave(pg.id, { data: serializePage(els) }); bump();
  };
  const redo = () => {
    commitText();
    const pg = page(); if (!pg) return;
    const els = redoStep(hist(pg.id), pg.els);
    if (!els) return;
    updateEls(els); setSel(null); queueSave(pg.id, { data: serializePage(els) }); bump();
  };
  const deleteSel = () => {
    const pg = page();
    if (!pg || !selRef.current) return;
    commit(pg.els.filter((e) => e.id !== selRef.current));
    setSel(null);
  };

  // ---------- Salvamento automático ----------
  const pending = React.useRef(new Map<string, { data?: string; paper?: string }>());
  const saveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = React.useRef(0);
  const flush = React.useCallback(async (keepalive = false) => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const entries = [...pending.current.entries()];
    pending.current.clear();
    if (!entries.length) return;
    inFlight.current++;
    setStatus('saving');
    try {
      await Promise.all(entries.map(([id, body]) => {
        const url = `/api/attempts/${attemptId}/pages/${id}`;
        const json = JSON.stringify(body);
        if (keepalive && json.length < 60000) return fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: json, keepalive: true });
        return api(url, { method: 'PATCH', body });
      }));
      inFlight.current--;
      setStatus(pending.current.size || inFlight.current ? 'dirty' : 'saved');
    } catch {
      inFlight.current--;
      for (const [id, body] of entries) pending.current.set(id, { ...body, ...pending.current.get(id) }); // mantém o mais recente
      setStatus('error');
    }
  }, [attemptId]);
  const queueSave = (id: string, patch: { data?: string; paper?: string }) => {
    pending.current.set(id, { ...pending.current.get(id), ...patch });
    setStatus('dirty');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flush(), autosaveMs);
  };
  React.useEffect(() => { flushRef.current = () => { commitText(); return flush(false); }; return () => { flushRef.current = null; }; }); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { onStatus(status); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') { commitText(); void flush(true); } };
    const onUnload = () => { commitText(); void flush(true); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onUnload);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onUnload); commitText(); void flush(true); };
  }, [flush]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Carregamento ----------
  const load = React.useCallback(async () => {
    setLoadState('loading');
    try {
      const rows = await api<ServerPage[]>(`/api/attempts/${attemptId}/pages`);
      pagesRef.current = rows.map((r) => ({ id: r.id, paper: (r.paper as Paper) || 'BLANK', els: parsePage(r.data) }));
      idxRef.current = 0;
      setLoadState('ready');
    } catch (e) { setLoadErr((e as Error).message); setLoadState('error'); }
  }, [attemptId]);
  React.useEffect(() => { void load(); }, [load]);

  // ---------- Tamanho do canvas ----------
  React.useEffect(() => {
    if (loadState !== 'ready') return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const apply = () => {
      const w = Math.floor(wrap.clientWidth), h = Math.floor(wrap.clientHeight);
      if (!w || !h) return; // oculto (modo texto) ou sem layout
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { w, h, dpr };
      for (const c of [baseRef.current, liveRef.current]) if (c) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = `${w}px`; c.style.height = `${h}px`; }
      if (firstFit.current) { firstFit.current = false; viewRef.current = fitWidthView(w, h); } else viewRef.current = clampView(viewRef.current, w, h);
      setZoomPct(Math.round(viewRef.current.zoom * 100));
      scheduleDraw(true);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [loadState]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rolagem/zoom com a roda (listener não-passivo para poder impedir a rolagem da página).
  React.useEffect(() => {
    const lc = liveRef.current;
    if (loadState !== 'ready' || !lc) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = lc.getBoundingClientRect();
      const { w, h } = sizeRef.current;
      const v = viewRef.current;
      if (e.ctrlKey || e.metaKey) setView(zoomAt(v, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015), w, h));
      else {
        const dx = e.shiftKey ? e.deltaY : e.deltaX, dy = e.shiftKey ? 0 : e.deltaY;
        setView({ ...v, ox: v.ox + dx / v.zoom, oy: v.oy + dy / v.zoom });
      }
    };
    lc.addEventListener('wheel', onWheel, { passive: false });
    return () => lc.removeEventListener('wheel', onWheel);
  }, [loadState]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Atalhos, colar imagem ----------
  const latest = React.useRef({ undo, redo, deleteSel, setTool, insertFile: (f: File) => void 0 as unknown });
  latest.current = { undo, redo, deleteSel, setTool, insertFile: (f: File) => insertFile(f) };
  React.useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (isEditable(e.target) || textEdRef.current) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? latest.current.redo() : latest.current.undo(); }
      else if (mod && k === 'y') { e.preventDefault(); latest.current.redo(); }
      else if (!mod && (e.key === 'Delete' || e.key === 'Backspace') && selRef.current) { e.preventDefault(); latest.current.deleteSel(); }
      else if (e.key === 'Escape') setSel(null);
      else if (!mod && !e.altKey && TOOL_KEYS[k]) latest.current.setTool(TOOL_KEYS[k]);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isEditable(e.target)) return;
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); latest.current.insertFile(f); }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('paste', onPaste);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('paste', onPaste); };
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Texto ----------
  function commitText() {
    const ed = textEdRef.current;
    if (!ed) return;
    setTextEd(null);
    const pg = page();
    if (!pg) return;
    if (!ed.text.trim()) { if (ed.id) commit(pg.els.filter((e) => e.id !== ed.id)); return; }
    if (ed.id) commit(pg.els.map((e) => (e.id === ed.id && e.t === 'text' ? { ...e, text: ed.text } : e)));
    else commit([...pg.els, { id: uid(), t: 'text', x: ed.x, y: ed.y, text: ed.text, c: ed.c, s: ed.s }]);
  }

  // ---------- Imagens ----------
  async function insertFile(file: File) {
    if (!file.type.startsWith('image/')) { toast.error('Selecione um arquivo de imagem.'); return; }
    setBusy(true);
    try {
      const up = await uploadImage(file, file.name || 'imagem.png', { attemptId });
      const dims = await new Promise<{ w: number; h: number }>((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => rej(new Error('Não foi possível ler a imagem.')); i.src = up.url; });
      const k = Math.min(1, 420 / dims.w, 420 / dims.h);
      const v = viewRef.current, { w: vw, h: vh } = sizeRef.current;
      const cx = v.ox + vw / v.zoom / 2, cy = v.oy + vh / v.zoom / 2;
      const el: El = { id: uid(), t: 'img', x: Math.max(0, cx - (dims.w * k) / 2), y: Math.max(0, cy - (dims.h * k) / 2), w: dims.w * k, h: dims.h * k, src: up.url };
      commit([...(page()?.els ?? []), el]);
      setToolState('select'); setSel(el.id);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  // ---------- Ponteiro ----------
  const rectOf = () => liveRef.current!.getBoundingClientRect();
  const handleAt = (el: El, x: number, y: number) => { const b = bbox(el), r = 14 / viewRef.current.zoom; return Math.abs(x - (b.x2 + 4 / viewRef.current.zoom)) <= r && Math.abs(y - (b.y2 + 4 / viewRef.current.zoom)) <= r; };

  const cancelDrag = () => { dragRef.current = null; };

  const onPointerDown = (e: React.PointerEvent) => {
    if (textEdRef.current) { commitText(); return; }
    const lc = liveRef.current!;
    lc.setPointerCapture(e.pointerId);
    const r = rectOf(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    pointers.current.set(e.pointerId, { x: sx, y: sy });
    if (e.pointerType === 'touch' && pointers.current.size === 2) {
      // Dois dedos: zoom/deslocamento; descarta o traço que estava começando.
      const [a, b] = [...pointers.current.values()];
      if (dragRef.current && dragRef.current.kind !== 'pan') { const d = dragRef.current; if (d.kind === 'erase' || d.kind === 'move' || d.kind === 'resize') finalize(d.start); }
      cancelDrag();
      const c0 = toPage((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch.current = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: viewRef.current.zoom, px: c0.x, py: c0.y };
      scheduleDraw(false);
      return;
    }
    if (pointers.current.size > 1) return;
    const t = toolRef.current;
    if (e.button === 1 || t === 'hand') { dragRef.current = { kind: 'pan', sx, sy, ox: viewRef.current.ox, oy: viewRef.current.oy }; return; }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pg = page();
    if (!pg) return;
    const pt = toPage(sx, sy);
    const z = viewRef.current.zoom;
    if (t === 'pen' || t === 'hl') {
      const s = stylesRef.current[t];
      dragRef.current = { kind: 'stroke', el: { id: uid(), t: 's', k: t, c: s.c, w: s.w, o: s.o, p: [round1(pt.x), round1(pt.y)] } };
    } else if (t === 'shape') {
      const s = stylesRef.current.shape;
      dragRef.current = { kind: 'shape', el: { id: uid(), t: 'shape', k: shapeKindRef.current, c: s.c, w: s.w, o: s.o, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y } };
    } else if (t === 'eraser') {
      dragRef.current = { kind: 'erase', last: pt, start: pg.els };
      updateEls(eraseAt(pg.els, pt.x, pt.y, pt.x, pt.y, eraserRef.current));
    } else if (t === 'text') {
      const hit = [...pg.els].reverse().find((el) => el.t === 'text' && hitTest(el, pt.x, pt.y, 4 / z));
      if (hit && hit.t === 'text') setTextEd({ id: hit.id, x: hit.x, y: hit.y, text: hit.text, c: hit.c, s: hit.s });
      else setTextEd({ id: null, x: pt.x, y: pt.y, text: '', c: txtRef.current.c, s: txtRef.current.s });
    } else if (t === 'select') {
      const cur = selRef.current ? pg.els.find((el) => el.id === selRef.current) : null;
      if (cur && handleAt(cur, pt.x, pt.y)) {
        const b = bbox(cur);
        dragRef.current = { kind: 'resize', id: cur.id, orig: cur, ox: b.x1, oy: b.y1, hx: b.x2, hy: b.y2, start: pg.els };
      } else {
        const hit = [...pg.els].reverse().find((el) => hitTest(el, pt.x, pt.y, 8 / z));
        setSel(hit?.id ?? null);
        if (hit) dragRef.current = { kind: 'move', id: hit.id, orig: hit, x0: pt.x, y0: pt.y, start: pg.els };
      }
    }
    scheduleDraw(false);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const r = rectOf(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (toolRef.current === 'eraser') { hoverRef.current = toPage(sx, sy); if (!dragRef.current) scheduleDraw(false); }
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: sx, y: sy });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const p = pinch.current, { w, h } = sizeRef.current;
      const zoom = Math.min(4, Math.max(0.25, p.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / p.d0)));
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      viewRef.current = clampView({ zoom, ox: p.px - cx / zoom, oy: p.py - cy / zoom }, w, h);
      setZoomPct(Math.round(viewRef.current.zoom * 100));
      scheduleDraw(true);
      return;
    }
    const d = dragRef.current;
    if (!d) return;
    const z = viewRef.current.zoom;
    if (d.kind === 'pan') {
      setView({ zoom: z, ox: d.ox - (sx - d.sx) / z, oy: d.oy - (sy - d.sy) / z });
    } else if (d.kind === 'stroke') {
      const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [];
      const list = evs.length ? evs : [e.nativeEvent as PointerEvent];
      const p = d.el.p;
      for (const ev of list) {
        const q = toPage(ev.clientX - r.left, ev.clientY - r.top);
        const x = round1(q.x), y = round1(q.y);
        if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) >= 0.6) p.push(x, y);
      }
      scheduleDraw(false);
    } else if (d.kind === 'shape') {
      const q = toPage(sx, sy);
      let x2 = q.x, y2 = q.y;
      if (e.shiftKey) {
        const dx = x2 - d.el.x1, dy = y2 - d.el.y1;
        if (d.el.k === 'line' || d.el.k === 'arrow') { const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy); x2 = d.el.x1 + len * Math.cos(ang); y2 = d.el.y1 + len * Math.sin(ang); }
        else { const m = Math.max(Math.abs(dx), Math.abs(dy)); x2 = d.el.x1 + Math.sign(dx || 1) * m; y2 = d.el.y1 + Math.sign(dy || 1) * m; }
      }
      d.el = { ...d.el, x2, y2 };
      scheduleDraw(false);
    } else if (d.kind === 'erase') {
      const q = toPage(sx, sy), pg = page();
      if (pg) { const next = eraseAt(pg.els, d.last.x, d.last.y, q.x, q.y, eraserRef.current); if (next !== pg.els) updateEls(next); }
      d.last = q;
      scheduleDraw(false);
    } else if (d.kind === 'move') {
      const q = toPage(sx, sy), pg = page();
      if (pg) updateEls(pg.els.map((el) => (el.id === d.id ? moveEl(d.orig, q.x - d.x0, q.y - d.y0) : el)));
    } else if (d.kind === 'resize') {
      const q = toPage(sx, sy), pg = page();
      if (pg) {
        let kx = Math.max(0.05, (q.x - d.ox) / Math.max(1, d.hx - d.ox)), ky = Math.max(0.05, (q.y - d.oy) / Math.max(1, d.hy - d.oy));
        if (keepsAspect(d.orig)) kx = ky = Math.max(kx, ky);
        updateEls(pg.els.map((el) => (el.id === d.id ? scaleEl(d.orig, d.ox, d.oy, kx, ky) : el)));
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) { if (pointers.current.size < 2) pinch.current = null; return; }
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    const pg = page();
    if (!pg) return;
    if (d.kind === 'stroke') commit([...pg.els, d.el]);
    else if (d.kind === 'shape') { if (Math.abs(d.el.x2 - d.el.x1) + Math.abs(d.el.y2 - d.el.y1) >= 4) commit([...pg.els, d.el]); else scheduleDraw(false); }
    else if (d.kind === 'erase' || d.kind === 'move' || d.kind === 'resize') { finalize(d.start); if (d.kind === 'erase') setSel(null); }
    scheduleDraw(false);
  };
  const onPointerLeave = () => { hoverRef.current = null; if (!dragRef.current) scheduleDraw(false); };

  // ---------- Páginas ----------
  const goto = (i: number) => {
    commitText();
    if (i < 0 || i >= pagesRef.current.length) return;
    idxRef.current = i;
    setSel(null);
    viewRef.current = clampView({ ...viewRef.current, oy: -16 }, sizeRef.current.w, sizeRef.current.h);
    scheduleDraw(true);
    bump();
  };
  const addPage = async () => {
    commitText();
    setBusy(true);
    try {
      const row = await api<ServerPage>(`/api/attempts/${attemptId}/pages`, { body: { paper: page()?.paper } });
      pagesRef.current = [...pagesRef.current, { id: row.id, paper: (row.paper as Paper) || 'BLANK', els: [] }];
      goto(pagesRef.current.length - 1);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const removePage = async () => {
    const pg = page();
    if (!pg) return;
    if (pagesRef.current.length <= 1) { toast.info('O caderno precisa ter ao menos uma página. Use “Limpar página” para apagar o conteúdo.'); return; }
    const ok = await confirm({ title: `Excluir a página ${idxRef.current + 1}?`, description: 'Todo o conteúdo desta página será apagado e não poderá ser recuperado.', confirmLabel: 'Excluir página', danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      pending.current.delete(pg.id);
      await flush();
      const rows = await api<ServerPage[]>(`/api/attempts/${attemptId}/pages/${pg.id}`, { method: 'DELETE' });
      histRef.current.delete(pg.id);
      const keep = new Map(pagesRef.current.map((p) => [p.id, p]));
      pagesRef.current = rows.map((r) => keep.get(r.id) ?? { id: r.id, paper: (r.paper as Paper) || 'BLANK', els: parsePage(r.data) });
      idxRef.current = Math.min(idxRef.current, pagesRef.current.length - 1);
      setSel(null); scheduleDraw(true); bump();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const clearPage = async () => {
    const pg = page();
    if (!pg || !pg.els.length) { toast.info('A página já está vazia.'); return; }
    const ok = await confirm({ title: 'Limpar a página inteira?', description: 'Todos os traços, textos, formas e imagens desta página serão removidos. Você ainda poderá desfazer com Ctrl+Z enquanto não sair desta tela.', confirmLabel: 'Limpar página', danger: true });
    if (!ok) return;
    commit([]); setSel(null);
  };
  const changePaper = (paper: Paper) => {
    const pg = page();
    if (!pg) return;
    pagesRef.current[idxRef.current] = { ...pg, paper };
    queueSave(pg.id, { paper });
    scheduleDraw(true); bump();
  };

  // ---------- UI ----------
  if (loadState === 'loading') return <Skeleton className={cn('h-[560px]', !visible && 'hidden')} />;
  if (loadState === 'error') return <div className={cn('rounded-xl border border-border bg-card p-6 text-center text-[13px]', !visible && 'hidden')}><p className="mb-3 text-danger">{loadErr || 'Não foi possível carregar o caderno.'}</p><Button onClick={() => void load()}>Tentar de novo</Button></div>;

  const pg = page()!;
  const pages = pagesRef.current;
  const h = hist(pg.id);
  const activeStyle = tool === 'pen' || tool === 'hl' || tool === 'shape' ? styles[tool] : null;
  const patchStyle = (p: Partial<Style>) => { if (tool === 'pen' || tool === 'hl' || tool === 'shape') setStyles((s) => ({ ...s, [tool]: { ...s[tool], ...p } })); };
  const v = viewRef.current;
  const cursor = tool === 'hand' ? 'grab' : tool === 'eraser' ? 'none' : tool === 'text' ? 'text' : tool === 'select' ? 'default' : 'crosshair';
  const palette = tool === 'hl' ? HL_COLORS : INK;
  const colorNow = tool === 'text' ? txt.c : activeStyle?.c;
  const setColor = (c: string) => (tool === 'text' ? setTxt((t) => ({ ...t, c })) : patchStyle({ c }));

  return (
    <div className={cn('flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card', !visible && 'hidden')} style={{ height: 'max(540px, calc(100vh - 235px))' }} data-testid="notebook">
      {/* Ferramentas */}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-b border-border px-2 py-1.5">
        <ToolBtn icon={MousePointer2} label="Selecionar (V)" active={tool === 'select'} onClick={() => setTool('select')} />
        <ToolBtn icon={Hand} label="Mover a folha (M)" active={tool === 'hand'} onClick={() => setTool('hand')} />
        <span className="mx-1 h-5 w-px bg-border" />
        <ToolBtn icon={Pencil} label="Lápis (P)" active={tool === 'pen'} onClick={() => setTool('pen')} />
        <ToolBtn icon={Highlighter} label="Marcador de texto (H)" active={tool === 'hl'} onClick={() => setTool('hl')} />
        <ToolBtn icon={Eraser} label="Borracha (E)" active={tool === 'eraser'} onClick={() => setTool('eraser')} />
        <ToolBtn icon={Type} label="Texto (T)" active={tool === 'text'} onClick={() => setTool('text')} />
        <ToolBtn icon={Shapes} label="Formas (F)" active={tool === 'shape'} onClick={() => setTool('shape')} />
        <ToolBtn icon={busy ? Spinner : ImagePlus} label="Inserir imagem" onClick={() => fileRef.current?.click()} disabled={busy} />
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void insertFile(f); }} />
        <span className="mx-1 h-5 w-px bg-border" />
        <ToolBtn icon={Undo2} label="Desfazer (Ctrl+Z)" onClick={undo} disabled={!h.undo.length} />
        <ToolBtn icon={Redo2} label="Refazer (Ctrl+Y)" onClick={redo} disabled={!h.redo.length} />
        <ToolBtn icon={Trash2} label="Limpar página" onClick={() => void clearPage()} />
        <div className="ml-auto flex items-center gap-1">
          <Select value={pg.paper} onChange={(e) => changePaper(e.target.value as Paper)} className="h-8 w-auto py-0 text-[12.5px]" aria-label="Tipo de folha">
            {PAPERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
          <ToolBtn icon={ZoomOut} label="Reduzir" onClick={() => zoomBy(1 / 1.25)} />
          <button type="button" onClick={fit} title="Ajustar à largura" className="h-8 min-w-[48px] rounded-md px-1 text-[12px] text-muted tabular-nums hover:bg-subtle">{zoomPct}%</button>
          <ToolBtn icon={ZoomIn} label="Ampliar" onClick={() => zoomBy(1.25)} />
          <ToolBtn icon={Maximize} label="Ajustar à largura" onClick={fit} />
          <ToolBtn icon={wide ? Minimize2 : Maximize2} label={wide ? 'Reduzir área do caderno' : 'Ampliar área do caderno'} active={wide} onClick={onToggleWide} />
        </div>
      </div>

      {/* Opções da ferramenta */}
      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-subtle/40 px-3 py-1 text-[12.5px] text-muted">
        {(tool === 'pen' || tool === 'hl' || tool === 'shape' || tool === 'text') && (
          <div className="flex items-center gap-1.5">
            {palette.map((c) => <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => setColor(c)} className={cn('h-5 w-5 rounded-full border-2', colorNow === c ? 'border-primary' : 'border-border')} style={{ background: c }} />)}
            <label className="relative ml-0.5 h-5 w-5 cursor-pointer overflow-hidden rounded-full border border-border" title="Outra cor" style={{ background: 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)' }}>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(colorNow ?? '') ? colorNow : '#000000'} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Escolher cor" />
            </label>
          </div>
        )}
        {activeStyle && (
          <>
            <div className="flex items-center gap-1" role="group" aria-label="Espessura">
              <span>Espessura</span>
              {WIDTHS[tool as 'pen' | 'hl' | 'shape'].map((w) => (
                <button key={w} type="button" aria-label={`Espessura ${w}`} aria-pressed={activeStyle.w === w} onClick={() => patchStyle({ w })} className={cn('flex h-7 w-7 items-center justify-center rounded-md', activeStyle.w === w ? 'bg-primary-soft' : 'hover:bg-subtle')}>
                  <span className="rounded-full bg-fg" style={{ width: Math.min(18, Math.max(3, w)), height: Math.min(18, Math.max(3, w)) }} />
                </button>
              ))}
              <input type="range" min={1} max={tool === 'hl' ? 40 : 24} step={0.5} value={activeStyle.w} onChange={(e) => patchStyle({ w: Number(e.target.value) })} className="w-24" aria-label="Espessura do traço" />
              <span className="w-8 tabular-nums">{activeStyle.w}px</span>
            </div>
            <label className="flex items-center gap-2">Opacidade
              <input type="range" min={10} max={100} step={5} value={Math.round(activeStyle.o * 100)} onChange={(e) => patchStyle({ o: Number(e.target.value) / 100 })} className="w-24" aria-label="Opacidade" />
              <span className="w-9 tabular-nums">{Math.round(activeStyle.o * 100)}%</span>
            </label>
          </>
        )}
        {tool === 'shape' && (
          <div className="flex items-center gap-0.5" role="group" aria-label="Forma">
            {SHAPES.map((s) => <ToolBtn key={s.k} icon={s.icon} label={s.label} active={shapeKind === s.k} onClick={() => setShapeKindState(s.k)} />)}
            <span className="ml-1">Shift mantém proporção</span>
          </div>
        )}
        {tool === 'text' && (
          <label className="flex items-center gap-2">Tamanho
            <input type="range" min={12} max={96} step={2} value={txt.s} onChange={(e) => setTxt((t) => ({ ...t, s: Number(e.target.value) }))} className="w-28" aria-label="Tamanho do texto" />
            <span className="w-9 tabular-nums">{txt.s}px</span>
            <span className="hidden sm:inline">Clique na folha para digitar · Esc ou clique fora confirma</span>
          </label>
        )}
        {tool === 'eraser' && (
          <>
            <label className="flex items-center gap-2">Tamanho da borracha
              <input type="range" min={4} max={60} value={eraserR} onChange={(e) => setEraserR(Number(e.target.value))} className="w-28" aria-label="Tamanho da borracha" />
              <span className="w-9 tabular-nums">{eraserR * 2}px</span>
            </label>
            <span>Apaga só a parte tocada do traço; formas, textos e imagens saem por inteiro.</span>
            <Button size="sm" variant="outline" onClick={() => void clearPage()}><Trash2 className="h-3.5 w-3.5" /> Limpar página</Button>
          </>
        )}
        {tool === 'select' && (
          <>
            <span>{sel ? 'Arraste para mover · alça no canto para redimensionar' : 'Clique em um elemento para selecioná-lo'}</span>
            {sel && <Button size="sm" variant="outline" onClick={deleteSel}><Trash2 className="h-3.5 w-3.5" /> Excluir elemento</Button>}
          </>
        )}
        {tool === 'hand' && <span>Arraste para mover a folha · Ctrl + roda do mouse (ou pinça) dá zoom</span>}
      </div>

      {/* Folha */}
      <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden bg-[#8b909a]">
        <canvas ref={baseRef} className="absolute inset-0" />
        <canvas ref={liveRef} className="absolute inset-0 touch-none select-none" style={{ cursor }} onMouseDown={(e) => e.preventDefault()} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={onPointerLeave} onContextMenu={(e) => e.preventDefault()} aria-label="Folha do caderno digital" />
        {textEd && (
          <textarea
            ref={(el) => { if (el && document.activeElement !== el) requestAnimationFrame(() => el.focus()); }}
            value={textEd.text}
            rows={Math.max(1, textEd.text.split('\n').length)}
            onChange={(e) => setTextEd({ ...textEd, text: e.target.value })}
            onBlur={commitText}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); commitText(); } }}
            placeholder="Digite…"
            className="absolute resize-none rounded border border-dashed border-primary bg-white/90 p-0 outline-none"
            style={{ left: (textEd.x - v.ox) * v.zoom, top: (textEd.y - v.oy) * v.zoom, fontSize: textEd.s * v.zoom, lineHeight: 1.3, color: textEd.c, minWidth: 120, fieldSizing: 'content' } as React.CSSProperties}
          />
        )}
      </div>

      {/* Páginas */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-2 py-1.5">
        <ToolBtn icon={ChevronLeft} label="Página anterior" onClick={() => goto(idxRef.current - 1)} disabled={idxRef.current === 0} />
        <span className="min-w-[88px] text-center text-[12.5px] font-medium tabular-nums" aria-live="polite">Página {idxRef.current + 1} de {pages.length}</span>
        <ToolBtn icon={ChevronRight} label="Próxima página" onClick={() => goto(idxRef.current + 1)} disabled={idxRef.current >= pages.length - 1} />
        <Button size="sm" variant="outline" onClick={() => void addPage()} disabled={busy}><Plus className="h-3.5 w-3.5" /> Nova página</Button>
        <Button size="sm" variant="ghost" onClick={() => void removePage()} disabled={busy || pages.length <= 1}><Trash2 className="h-3.5 w-3.5" /> Excluir página</Button>
        <ToolBtn icon={LayoutGrid} label={thumbs ? 'Ocultar prévias' : 'Mostrar prévias'} active={thumbs} onClick={() => setThumbs((t) => !t)} />
        {status === 'error' && <button type="button" className="ml-auto text-[12.5px] font-medium text-danger underline" onClick={() => void flush()}>Falha ao salvar o caderno — tentar de novo</button>}
      </div>
      {thumbs && (
        <div className="flex gap-2 overflow-x-auto border-t border-border bg-subtle/40 px-2 py-2" aria-label="Prévia das páginas">
          {pages.map((p, i) => <Thumb key={p.id} page={p} index={i} active={i === idxRef.current} onClick={() => goto(i)} />)}
        </div>
      )}
    </div>
  );

  function setShapeKindState(k: ShapeKind) { setShapeKind(k); }
}
