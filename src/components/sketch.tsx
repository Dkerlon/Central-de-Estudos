'use client';
import * as React from 'react';
import { Eraser, Pen, RotateCcw, Trash2 } from 'lucide-react';
import { Button, Dialog } from './ui';
import { cn } from '@/lib/utils';

const COLORS = ['#111827', '#dc2626', '#2563eb', '#059669', '#d97706', '#7c3aed'];

/** Quadro de desenho simples: caneta, borracha, desfazer. Exporta PNG. */
export function SketchPad({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (png: Blob) => void | Promise<void> }) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [color, setColor] = React.useState(COLORS[0]);
  const [size, setSize] = React.useState(3);
  const [eraser, setEraser] = React.useState(false);
  const history = React.useRef<ImageData[]>([]);
  const drawing = React.useRef(false);
  const [dirty, setDirty] = React.useState(false);

  const reset = React.useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    history.current = [];
    setDirty(false);
  }, []);

  React.useEffect(() => {
    if (open) requestAnimationFrame(reset);
  }, [open, reset]);

  const pos = (e: React.PointerEvent) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  const down = (e: React.PointerEvent) => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    history.current.push(ctx.getImageData(0, 0, c.width, c.height));
    if (history.current.length > 30) history.current.shift();
    drawing.current = true;
    c.setPointerCapture(e.pointerId);
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = eraser ? '#ffffff' : color;
    ctx.lineWidth = eraser ? size * 4 : size;
    ctx.lineTo(p.x + 0.01, p.y + 0.01);
    ctx.stroke();
    setDirty(true);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = canvas.current!.getContext('2d')!;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const up = () => { drawing.current = false; };
  const undo = () => {
    const prev = history.current.pop();
    if (prev) canvas.current!.getContext('2d')!.putImageData(prev, 0, 0);
    if (!history.current.length) setDirty(false);
  };
  const finish = () => canvas.current!.toBlob((b) => b && onDone(b), 'image/png');

  return (
    <Dialog open={open} onClose={onClose} title="Desenho e anotações" description="Desenhe com o mouse, caneta ou dedo. O desenho é inserido como imagem." size="xl"
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!dirty} onClick={finish}>Inserir no texto</Button></>}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button size="sm" variant={eraser ? 'secondary' : 'outline'} onClick={() => setEraser(false)}><Pen className="h-3.5 w-3.5" /> Caneta</Button>
          <Button size="sm" variant={eraser ? 'outline' : 'secondary'} onClick={() => setEraser(true)}><Eraser className="h-3.5 w-3.5" /> Borracha</Button>
        </div>
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => { setColor(c); setEraser(false); }} className={cn('h-6 w-6 rounded-full border-2', color === c && !eraser ? 'border-primary' : 'border-transparent')} style={{ background: c }} />
          ))}
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-muted">Espessura
          <input type="range" min={1} max={12} value={size} onChange={(e) => setSize(Number(e.target.value))} />
        </label>
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={undo}><RotateCcw className="h-3.5 w-3.5" /> Desfazer</Button>
          <Button size="sm" variant="ghost" onClick={reset}><Trash2 className="h-3.5 w-3.5" /> Limpar</Button>
        </div>
      </div>
      <canvas ref={canvas} width={1100} height={620} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="w-full touch-none rounded-lg border border-border bg-white" style={{ cursor: 'crosshair', aspectRatio: '1100 / 620' }} />
    </Dialog>
  );
}
