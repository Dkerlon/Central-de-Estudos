'use client';
import * as React from 'react';
import { useEditor, EditorContent, type Editor, type Extensions } from '@tiptap/react';
import { Extension, InputRule } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import { Mathematics } from '@tiptap/extension-mathematics';
import { Bold, Italic, Underline as UnderlineIcon, Highlighter, Heading2, Heading3, List, ListOrdered, SquareCode, Quote, Table2, ImagePlus, Undo2, Redo2, PenLine, ListChecks, Pi, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { uploadImage } from '@/lib/api';
import { pasteStrength, richTextToHtml } from '@/lib/rich-text';
import { Button, Dialog, Popover } from './ui';
import { MathField } from './math';
import { SketchPad } from './sketch';

type Refs = { questionId?: string; attemptId?: string; lessonId?: string };

function buildExtensions(opts: { editable: boolean; placeholder?: string; onMathClick?: (kind: 'inline' | 'block', latex: string, pos: number) => void }): Extensions {
  const katexOptions = { throwOnError: true, strict: 'ignore' as const, trust: false };
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: !opts.editable, autolink: false } }),
    Highlight,
    Image.configure({ allowBase64: false, inline: false }),
    TableKit.configure({ table: { resizable: false } }),
    Mathematics.configure({
      katexOptions,
      inlineOptions: opts.editable && opts.onMathClick ? { onClick: (node, pos) => opts.onMathClick!('inline', node.attrs.latex, pos) } : undefined,
      blockOptions: opts.editable && opts.onMathClick ? { onClick: (node, pos) => opts.onMathClick!('block', node.attrs.latex, pos) } : undefined,
    }),
    ...(opts.editable ? [SingleDollarMath] : []),
    ...(opts.editable ? [Placeholder.configure({ placeholder: opts.placeholder ?? 'Escreva aqui… use $x^2$ para fórmulas rápidas.' })] : []),
  ];
}

/** Atalho: digitar $x^2$ vira uma fórmula na linha (a regra padrão do Tiptap exige dois cifrões). */
const SingleDollarMath = Extension.create({
  name: 'singleDollarMath',
  addInputRules() {
    return [
      new InputRule({
        find: /(^|[^$\\])\$([^$\n]+?)\$$/,
        handler: ({ state, range, match }) => {
          const type = state.schema.nodes.inlineMath;
          const latex = match[2]?.trim();
          if (!type || !latex) return null;
          state.tr.replaceWith(range.from + match[1].length, range.to, type.create({ latex }));
        },
      }),
    ];
  },
});

const clean = (html: string) => (html === '<p></p>' ? '' : html);

/* ---------- Visualização somente leitura ---------- */
export function RichView({ html, className, empty }: { html: string; className?: string; empty?: React.ReactNode }) {
  const editor = useEditor({ immediatelyRender: false, editable: false, extensions: buildExtensions({ editable: false }), content: html || '' });
  React.useEffect(() => {
    if (editor && clean(editor.getHTML()) !== (html || '')) editor.commands.setContent(html || '', { emitUpdate: false });
  }, [editor, html]);
  if (!html && empty) return <>{empty}</>;
  return <div className={cn('rich', className)}><EditorContent editor={editor} /></div>;
}

/* ---------- Editor ---------- */
const QUICK = [
  ['\\frac{a}{b}', 'a/b'], ['\\sqrt{x}', '√'], ['x^{2}', 'x²'], ['x_{n}', 'xₙ'], ['\\pi', 'π'], ['\\infty', '∞'], ['\\pm', '±'], ['\\times', '×'],
  ['\\div', '÷'], ['\\leq', '≤'], ['\\geq', '≥'], ['\\neq', '≠'], ['\\approx', '≈'], ['\\Delta', 'Δ'], ['\\theta', 'θ'], ['\\alpha', 'α'],
  ['\\in', '∈'], ['\\cup', '∪'], ['\\cap', '∩'], ['\\mathbb{R}', 'ℝ'], ['\\sum_{i=1}^{n}', 'Σ'], ['\\log_{b}', 'log'], ['\\to', '→'], ['^{\\circ}', '°'],
] as const;

type MathState = { open: boolean; kind: 'inline' | 'block'; latex: string; pos: number | null };

export function RichEditor({ value, onChange, placeholder, minHeight = 160, refs, toolbar = 'full', className, onReady }: { value: string; onChange: (html: string) => void; placeholder?: string; minHeight?: number; refs?: Refs; toolbar?: 'full' | 'basic'; className?: string; onReady?: (e: Editor) => void }) {
  const [math, setMath] = React.useState<MathState>({ open: false, kind: 'inline', latex: '', pos: null });
  const [sketch, setSketch] = React.useState(false);
  const last = React.useRef(value);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const refsRef = React.useRef(refs);
  refsRef.current = refs;
  const editorRef = React.useRef<Editor | null>(null);

  const insertImageFile = React.useCallback(async (file: File | Blob, name = 'imagem.png') => {
    const t = toast.loading('Enviando imagem…');
    try {
      const up = await uploadImage(file, name, refsRef.current);
      editorRef.current?.chain().focus().setImage({ src: up.url, alt: name }).run();
      toast.success('Imagem inserida', { id: t });
    } catch (e) {
      toast.error((e as Error).message, { id: t });
    }
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: buildExtensions({ editable: true, placeholder, onMathClick: (kind, latex, pos) => setMath({ open: true, kind, latex, pos }) }),
    content: value || '',
    editorProps: {
      attributes: { 'aria-label': 'Editor de texto', style: `min-height:${minHeight}px` },
      handlePaste: (_v, ev) => {
        const f = Array.from(ev.clipboardData?.files ?? []).find((x) => x.type.startsWith('image/'));
        if (f) {
          void insertImageFile(f, f.name || 'colado.png');
          return true;
        }
        // Texto com LaTeX/Markdown (ex.: gerado por uma IA): converte na hora, sem precisar dos botões.
        const cd = ev.clipboardData;
        const text = cd?.getData('text/plain') ?? '';
        const clip = cd?.getData('text/html') ?? '';
        if (!text || clip.includes('data-pm-slice') || clip.includes('data-latex')) return false; // cópia de dentro do próprio editor
        const strength = pasteStrength(text);
        if (strength === 'none' || (strength === 'weak' && clip)) return false;
        const html = richTextToHtml(text);
        if (!html) return false;
        editorRef.current?.chain().focus().insertContent(html).run();
        return true;
      },
      handleDrop: (_v, ev) => {
        const f = Array.from((ev as DragEvent).dataTransfer?.files ?? []).find((x) => x.type.startsWith('image/'));
        if (!f) return false;
        void insertImageFile(f, f.name);
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      const html = clean(editor.getHTML());
      last.current = html;
      onChange(html);
    },
  });
  editorRef.current = editor;

  React.useEffect(() => {
    if (editor) onReady?.(editor);
  }, [editor, onReady]);

  React.useEffect(() => {
    if (editor && value !== last.current) {
      last.current = value;
      editor.commands.setContent(value || '', { emitUpdate: false });
    }
  }, [editor, value]);

  const applyMath = () => {
    if (!editor) return;
    const latex = math.latex.trim();
    if (!latex) { setMath((m) => ({ ...m, open: false })); return; }
    const c = editor.chain().focus();
    if (math.pos !== null) (math.kind === 'inline' ? c.updateInlineMath({ latex, pos: math.pos }) : c.updateBlockMath({ latex, pos: math.pos })).run();
    else (math.kind === 'inline' ? c.insertInlineMath({ latex }) : c.insertBlockMath({ latex })).run();
    setMath((m) => ({ ...m, open: false }));
  };
  const removeMath = () => {
    if (editor && math.pos !== null) (math.kind === 'inline' ? editor.chain().focus().deleteInlineMath({ pos: math.pos }) : editor.chain().focus().deleteBlockMath({ pos: math.pos })).run();
    setMath((m) => ({ ...m, open: false }));
  };

  const addStep = () => {
    if (!editor) return;
    const n = (editor.getHTML().match(/<h3[^>]*>\s*Etapa \d+/g) ?? []).length + 1;
    editor.chain().focus().insertContent(`<h3>Etapa ${n}</h3><p></p>`).run();
  };

  return (
    <div className={cn('rounded-xl border border-border bg-card focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/15', className)}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border px-1.5 py-1">
        <Tb editor={editor} title="Negrito (Ctrl+B)" active="bold" onClick={(e) => e.chain().focus().toggleBold().run()}><Bold className="h-4 w-4" /></Tb>
        <Tb editor={editor} title="Itálico (Ctrl+I)" active="italic" onClick={(e) => e.chain().focus().toggleItalic().run()}><Italic className="h-4 w-4" /></Tb>
        <Tb editor={editor} title="Sublinhado" active="underline" onClick={(e) => e.chain().focus().toggleUnderline().run()}><UnderlineIcon className="h-4 w-4" /></Tb>
        <Tb editor={editor} title="Destacar" active="highlight" onClick={(e) => e.chain().focus().toggleHighlight().run()}><Highlighter className="h-4 w-4" /></Tb>
        <Sep />
        <Tb editor={editor} title="Título" active={{ name: 'heading', attrs: { level: 2 } }} onClick={(e) => e.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="h-4 w-4" /></Tb>
        <Tb editor={editor} title="Subtítulo" active={{ name: 'heading', attrs: { level: 3 } }} onClick={(e) => e.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 className="h-4 w-4" /></Tb>
        <Tb editor={editor} title="Lista" active="bulletList" onClick={(e) => e.chain().focus().toggleBulletList().run()}><List className="h-4 w-4" /></Tb>
        <Tb editor={editor} title="Lista numerada" active="orderedList" onClick={(e) => e.chain().focus().toggleOrderedList().run()}><ListOrdered className="h-4 w-4" /></Tb>
        {toolbar === 'full' && (
          <>
            <Tb editor={editor} title="Citação" active="blockquote" onClick={(e) => e.chain().focus().toggleBlockquote().run()}><Quote className="h-4 w-4" /></Tb>
            <Tb editor={editor} title="Bloco de código" active="codeBlock" onClick={(e) => e.chain().focus().toggleCodeBlock().run()}><SquareCode className="h-4 w-4" /></Tb>
          </>
        )}
        <Sep />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setMath({ open: true, kind: 'inline', latex: '', pos: null })} className="flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] font-medium text-primary hover:bg-primary-soft" title="Inserir fórmula na linha">
          <Pi className="h-4 w-4" /> Fórmula
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setMath({ open: true, kind: 'block', latex: '', pos: null })} className="flex h-8 items-center rounded-md px-2 text-[12.5px] font-medium text-primary hover:bg-primary-soft" title="Inserir fórmula em bloco (centralizada)">
          Bloco ∑
        </button>
        <Popover
          trigger={({ toggle }) => <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={toggle} className="flex h-8 items-center rounded-md px-2 text-[12.5px] font-medium hover:bg-subtle" title="Símbolos frequentes">√ π ≤</button>}
        >
          {(close) => (
            <div className="grid w-[248px] grid-cols-6 gap-1">
              {QUICK.map(([latex, label]) => (
                <button key={latex} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { editor?.chain().focus().insertInlineMath({ latex }).run(); close(); }} className="h-8 rounded-md text-[14px] hover:bg-primary-soft hover:text-primary" title={latex}>{label}</button>
              ))}
            </div>
          )}
        </Popover>
        <Sep />
        {toolbar === 'full' && (
          <>
            <Tb editor={editor} title="Inserir tabela" onClick={(e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 className="h-4 w-4" /></Tb>
            {editor?.isActive('table') && (
              <>
                <MiniBtn onClick={() => editor.chain().focus().addRowAfter().run()}>+ linha</MiniBtn>
                <MiniBtn onClick={() => editor.chain().focus().addColumnAfter().run()}>+ coluna</MiniBtn>
                <MiniBtn onClick={() => editor.chain().focus().deleteRow().run()}>− linha</MiniBtn>
                <MiniBtn onClick={() => editor.chain().focus().deleteColumn().run()}>− coluna</MiniBtn>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().deleteTable().run()} className="flex h-8 w-8 items-center justify-center rounded-md text-danger hover:bg-danger-soft" title="Excluir tabela"><Trash2 className="h-4 w-4" /></button>
              </>
            )}
          </>
        )}
        <Tb editor={editor} title="Inserir imagem" onClick={() => fileRef.current?.click()}><ImagePlus className="h-4 w-4" /></Tb>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void insertImageFile(f, f.name); e.target.value = ''; }} />
        <Tb editor={editor} title="Desenhar / anotar" onClick={() => setSketch(true)}><PenLine className="h-4 w-4" /></Tb>
        {toolbar === 'full' && <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={addStep} className="flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] font-medium hover:bg-subtle" title="Adicionar etapa de resolução"><ListChecks className="h-4 w-4" /> Etapa</button>}
        <div className="ml-auto flex items-center">
          <Tb editor={editor} title="Desfazer" disabled={!editor?.can().undo()} onClick={(e) => e.chain().focus().undo().run()}><Undo2 className="h-4 w-4" /></Tb>
          <Tb editor={editor} title="Refazer" disabled={!editor?.can().redo()} onClick={(e) => e.chain().focus().redo().run()}><Redo2 className="h-4 w-4" /></Tb>
        </div>
      </div>
      <div className="rich px-4 py-3" style={{ minHeight }}>
        <EditorContent editor={editor} />
      </div>

      <Dialog
        open={math.open}
        onClose={() => setMath((m) => ({ ...m, open: false }))}
        title={math.pos !== null ? 'Editar fórmula' : math.kind === 'block' ? 'Inserir fórmula em bloco' : 'Inserir fórmula'}
        description="Use os botões para montar a expressão ou digite LaTeX diretamente."
        size="lg"
        footer={
          <>
            {math.pos !== null && <Button variant="ghost" className="mr-auto text-danger" onClick={removeMath}>Remover</Button>}
            <Button onClick={() => setMath((m) => ({ ...m, open: false }))}>Cancelar</Button>
            <Button variant="primary" onClick={applyMath}>{math.pos !== null ? 'Aplicar' : 'Inserir'}</Button>
          </>
        }
      >
        <MathField value={math.latex} onChange={(latex) => setMath((m) => ({ ...m, latex }))} display={math.kind === 'block'} autoFocus />
      </Dialog>

      <SketchPad open={sketch} onClose={() => setSketch(false)} onDone={async (blob) => { setSketch(false); await insertImageFile(blob, 'desenho.png'); }} />
    </div>
  );
}

function Sep() {
  return <span className="mx-1 h-5 w-px bg-border" />;
}

function MiniBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} className="h-8 rounded-md px-1.5 text-[11.5px] font-medium text-muted hover:bg-subtle hover:text-fg">{children}</button>;
}

function Tb({ editor, title, onClick, children, active, disabled }: { editor: Editor | null; title: string; onClick: (e: Editor) => void; children: React.ReactNode; active?: string | { name: string; attrs: Record<string, unknown> }; disabled?: boolean }) {
  const on = editor && active ? (typeof active === 'string' ? editor.isActive(active) : editor.isActive(active.name, active.attrs)) : false;
  return (
    <button type="button" title={title} aria-label={title} disabled={!editor || disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => editor && onClick(editor)} className={cn('flex h-8 w-8 items-center justify-center rounded-md transition hover:bg-subtle disabled:opacity-30', on && 'bg-primary-soft text-primary')}>
      {children}
    </button>
  );
}
