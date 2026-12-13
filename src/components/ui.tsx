'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import * as Lucide from 'lucide-react';
import { Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SubjectLite } from '@/lib/types';

/* ---------- Button ---------- */
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'; size?: 'sm' | 'md' | 'lg' | 'icon'; loading?: boolean };
export const Button = React.forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'secondary', size = 'md', loading, className, children, disabled, type = 'button', ...p }, ref) {
  const v = {
    primary: 'bg-primary text-primary-fg hover:opacity-90 shadow-sm',
    secondary: 'bg-subtle text-fg hover:bg-border/70',
    outline: 'border border-border bg-card hover:bg-subtle',
    ghost: 'hover:bg-subtle text-fg',
    danger: 'bg-danger text-white hover:opacity-90',
  }[variant];
  const s = { sm: 'h-8 px-2.5 text-[13px] gap-1.5', md: 'h-9 px-3.5 gap-2', lg: 'h-11 px-5 text-[15px] gap-2', icon: 'h-9 w-9 justify-center' }[size];
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={cn('inline-flex shrink-0 items-center rounded-lg font-medium whitespace-nowrap transition disabled:opacity-50 active:scale-[.98]', v, s, className)} {...p}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
});

/* ---------- Inputs ---------- */
const inputBase = 'w-full rounded-lg border border-border bg-card px-3 text-[14px] placeholder:text-muted/70 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60';
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(inputBase, 'h-9', className)} {...p} />;
});
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(inputBase, 'min-h-[84px] py-2 leading-relaxed', className)} {...p} />;
});
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return (
    <select ref={ref} className={cn(inputBase, 'h-9 appearance-none bg-no-repeat pr-8', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238d919b' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundPosition: 'right 10px center' }} {...p}>
      {children}
    </select>
  );
});

export function Field({ label, hint, error, children, className, required }: { label?: React.ReactNode; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string; required?: boolean }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label className="text-[13px] font-medium text-fg">
          {label} {required && <span className="text-danger">*</span>}
        </label>
      )}
      {children}
      {error ? <p className="text-[12px] text-danger">{error}</p> : hint ? <p className="text-[12px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 select-none">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={cn('relative h-5 w-9 rounded-full transition', checked ? 'bg-primary' : 'bg-border')}>
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
      {label && <span className="text-[13px]">{label}</span>}
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md' }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; size?: 'sm' | 'md' }) {
  return (
    <div className="inline-flex rounded-lg bg-subtle p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} className={cn('rounded-md font-medium transition', size === 'sm' ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[13px]', value === o.value ? 'bg-card text-fg shadow-sm' : 'text-muted hover:text-fg')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Layout bits ---------- */
export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-xl border border-border bg-card', className)} {...p}>{children}</div>;
}

export function Badge({ children, color, className, tone = 'neutral' }: { children: React.ReactNode; color?: string; className?: string; tone?: 'neutral' | 'primary' | 'success' | 'danger' | 'warn' }) {
  const t = { neutral: 'bg-subtle text-muted', primary: 'bg-primary-soft text-primary', success: 'bg-success-soft text-success', danger: 'bg-danger-soft text-danger', warn: 'bg-warn-soft text-warn' }[tone];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium whitespace-nowrap', !color && t, className)} style={color ? { background: `${color}1f`, color } : undefined}>
      {children}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions, back }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back}
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13.5px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin text-muted', className)} />;
}

export function EmptyState({ icon: Icon = Lucide.Inbox, title, description, action }: { icon?: React.ComponentType<{ className?: string }>; title: string; description?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="anim-fade flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-14 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-subtle"><Icon className="h-5 w-5 text-muted" /></div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-md text-[13.5px] text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-danger/30 bg-danger-soft px-6 py-10 text-center">
      <Lucide.TriangleAlert className="mb-2 h-6 w-6 text-danger" />
      <p className="text-[14px] font-medium text-danger">{message ?? 'Não foi possível carregar os dados.'}</p>
      {onRetry && <Button className="mt-3" onClick={onRetry} size="sm" variant="outline">Tentar novamente</Button>}
    </div>
  );
}

export function SubjectIcon({ name, className, style }: { name?: string; className?: string; style?: React.CSSProperties }) {
  const key = (name ?? 'book-open').split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');
  const Cmp = (Lucide as unknown as Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>>)[key] ?? Lucide.BookOpen;
  return <Cmp className={className} style={style} />;
}

export function SubjectBadge({ subject }: { subject: SubjectLite | undefined }) {
  if (!subject) return <Badge>Sem matéria</Badge>;
  return (
    <Badge color={subject.color}>
      <SubjectIcon name={subject.icon} className="h-3 w-3" />
      {subject.name}
    </Badge>
  );
}

/* ---------- Dialog ---------- */
export function Dialog({ open, onClose, title, description, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title?: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open || typeof document === 'undefined') return null;
  const w = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-[2px] sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={cn('anim-pop my-8 w-full rounded-2xl border border-border bg-card shadow-2xl', w)}>
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              {title && <h2 className="text-[16px] font-semibold">{title}</h2>}
              {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-md p-1 text-muted hover:bg-subtle"><X className="h-4 w-4" /></button>
          </div>
        )}
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Confirm (promessa) ---------- */
type ConfirmOpts = { title: string; description?: React.ReactNode; confirmLabel?: string; danger?: boolean };
const ConfirmCtx = React.createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => React.useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<{ opts: ConfirmOpts; resolve: (v: boolean) => void } | null>(null);
  const confirm = React.useCallback((opts: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ opts, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Dialog open={!!state} onClose={() => close(false)} title={state?.opts.title} size="sm"
        footer={<><Button onClick={() => close(false)}>Cancelar</Button><Button variant={state?.opts.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>{state?.opts.confirmLabel ?? 'Confirmar'}</Button></>}>
        <div className="text-[14px] text-muted">{state?.opts.description}</div>
      </Dialog>
    </ConfirmCtx.Provider>
  );
}

/* ---------- Dropdown simples ---------- */
export function Popover({ trigger, children, align = 'left', className }: { trigger: (p: { open: boolean; toggle: () => void }) => React.ReactNode; children: (close: () => void) => React.ReactNode; align?: 'left' | 'right'; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-block">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div className={cn('anim-pop absolute z-40 mt-1.5 min-w-[200px] rounded-xl border border-border bg-card p-1.5 shadow-xl', align === 'right' ? 'right-0' : 'left-0', className)}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ children, onClick, danger, icon: Icon }: { children: React.ReactNode; onClick?: () => void; danger?: boolean; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <button type="button" onClick={onClick} className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13.5px] hover:bg-subtle', danger && 'text-danger')}>
      {Icon && <Icon className="h-4 w-4 text-muted" />}
      {children}
    </button>
  );
}

export function Stat({ label, value, hint, icon: Icon, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; tone?: 'danger' | 'success' | 'warn' | 'primary' }) {
  const c = tone ? { danger: 'text-danger bg-danger-soft', success: 'text-success bg-success-soft', warn: 'text-warn bg-warn-soft', primary: 'text-primary bg-primary-soft' }[tone] : 'text-muted bg-subtle';
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
        {Icon && <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', c)}><Icon className="h-3.5 w-3.5" /></span>}
      </div>
      <div className="mt-1.5 text-[26px] leading-none font-semibold tracking-tight tabular-nums">{value}</div>
      {hint && <div className="mt-1.5 text-[12px] text-muted">{hint}</div>}
    </Card>
  );
}
