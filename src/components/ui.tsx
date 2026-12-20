import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import clsx from 'clsx';
import { useToastStore } from '@/store';

export function cn(...inputs: Parameters<typeof clsx>): string {
  return clsx(...inputs);
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft' | 'outline' | 'ai';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-[#4f46e5] text-white shadow-[0_8px_20px_rgba(79,70,229,0.22)] hover:bg-[#4338ca] active:bg-[#3730a3]',
  secondary:
    'border border-[#ddd7cb] bg-white text-[#2c3442] shadow-[0_1px_2px_rgba(30,35,45,0.04)] hover:border-[#cfc8b9] hover:bg-[#fbfaf7]',
  ghost: 'text-[#526071] hover:bg-black/[0.045] hover:text-[#1f2937]',
  danger: 'bg-[#be123c] text-white shadow-[0_8px_20px_rgba(190,18,60,0.16)] hover:bg-[#9f0f33]',
  soft: 'bg-[#eef0ff] text-[#4338ca] hover:bg-[#e3e5ff]',
  outline: 'border border-[#c9c2ff] bg-white/60 text-[#4338ca] hover:bg-[#f2f1ff]',
  ai: 'ai-gradient text-white shadow-[0_10px_26px_rgba(79,70,229,0.24)] hover:brightness-[1.04] active:brightness-95',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-11 gap-2 rounded-xl px-5 text-[15px]',
  icon: 'h-9 w-9 rounded-xl p-0 text-sm',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading = false, disabled, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        'focus-ring inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-all duration-150 disabled:pointer-events-none disabled:opacity-50',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: 'ghost' | 'secondary' | 'danger';
  size?: 'sm' | 'md';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, className, children, variant = 'ghost', size = 'md', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'focus-ring inline-flex shrink-0 items-center justify-center rounded-xl transition-colors disabled:pointer-events-none disabled:opacity-45',
        size === 'sm' ? 'h-8 w-8' : 'h-9 w-9',
        variant === 'ghost' && 'text-[#647080] hover:bg-black/[0.055] hover:text-[#1e293b]',
        variant === 'secondary' &&
          'border border-[#dfd9ce] bg-white text-[#424c5b] hover:bg-[#fbfaf7] hover:text-[#172033]',
        variant === 'danger' && 'text-[#be123c] hover:bg-[#fff1f2] hover:text-[#9f0f33]',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

export function Spinner({ className, size = 18 }: { className?: string; size?: number }) {
  return (
    <Loader2
      size={size}
      className={cn('animate-spin text-[#6f62e8]', className)}
      aria-hidden
    />
  );
}

export function PageLoading({ label = '正在加载…' }: { label?: string }) {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 text-sm text-[#7b8391]">
      <Spinner size={24} />
      <span>{label}</span>
    </div>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  hint,
  required,
}: {
  htmlFor?: string;
  children: ReactNode;
  hint?: string;
  required?: boolean;
}) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-[#3d4757]">
        {children}
        {required ? <span className="ml-0.5 text-[#be123c]">*</span> : null}
      </label>
      {hint ? <span className="text-[11px] text-[#8a909b]">{hint}</span> : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={cn('form-input', className)} {...rest} />;
  },
);

export const AutoTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function AutoTextarea({ className, value, onInput, ...rest }, ref) {
    const innerRef = useRef<HTMLTextAreaElement | null>(null);

    const setRefs = (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) {
        (ref as { current: HTMLTextAreaElement | null }).current = node;
      }
    };

    const resize = () => {
      const node = innerRef.current;
      if (!node) return;
      node.style.height = 'auto';
      const next = Math.max(node.scrollHeight, 0);
      node.style.height = `${next}px`;
    };

    useLayoutEffect(() => {
      resize();
    }, [value]);

    return (
      <textarea
        ref={setRefs}
        value={value}
        className={cn(className, 'resize-none overflow-hidden')}
        onInput={(event) => {
          resize();
          onInput?.(event);
        }}
        {...rest}
      />
    );
  },
);

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'focus-ring relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50',
        checked
          ? 'border-[#4f46e5] bg-[#4f46e5]'
          : 'border-[#d8d2c5] bg-[#eeeae1]',
      )}
    >
      <span
        className={cn(
          'inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]',
        )}
      />
    </button>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  ariaLabel,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-xl border border-[#e5e0d5] bg-[#f3f0e9]/80 p-0.5',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'focus-ring inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] px-3 text-xs font-medium transition-all',
              active
                ? 'bg-white text-[#222d3c] shadow-[0_1px_4px_rgba(30,35,45,0.12)]'
                : 'text-[#727b88] hover:text-[#2f3948]',
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Callout({
  tone = 'info',
  children,
  className,
}: {
  tone?: 'info' | 'warn' | 'danger' | 'success' | 'ai';
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-[13px] leading-6',
        tone === 'info' && 'border-[#dfe3ee] bg-[#f6f8fc] text-[#4c5870]',
        tone === 'warn' && 'border-[#f5dfb3] bg-[#fff9ec] text-[#8a5a12]',
        tone === 'danger' && 'border-[#fecdd3] bg-[#fff5f6] text-[#9f1239]',
        tone === 'success' && 'border-[#cde9dd] bg-[#f2fbf6] text-[#16634c]',
        tone === 'ai' && 'border-[#dfdcff] bg-[#f7f6ff] text-[#4338ca]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  hideHeader?: boolean;
  panelClassName?: string;
}

const modalSizes: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  hideHeader = false,
  panelClassName,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => panelRef.current?.focus(), 20);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6">
      <div
        className="animate-fade-in absolute inset-0 bg-[#11141b]/45 backdrop-blur-[2px]"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : '对话框'}
        tabIndex={-1}
        className={cn('dialog-panel relative w-full outline-none', modalSizes[size], panelClassName)}
      >
        {!hideHeader ? (
          <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6 sm:pt-6">
            <div className="min-w-0">
              {title ? (
                <h2 className="font-serif text-xl font-semibold tracking-tight text-[#1b2432]">
                  {title}
                </h2>
              ) : null}
              {description ? (
                <p className="mt-1.5 text-[13px] leading-6 text-[#737b89]">{description}</p>
              ) : null}
            </div>
            <IconButton label="关闭" onClick={onClose} className="-mr-1 -mt-1">
              <X size={18} />
            </IconButton>
          </div>
        ) : (
          <IconButton label="关闭" onClick={onClose} className="absolute right-3 top-3 z-10 bg-white/80">
            <X size={18} />
          </IconButton>
        )}
        <div className={cn(children ? 'px-5 py-4 sm:px-6 sm:py-5' : '', footer ? 'pb-2' : '')}>
          {children}
        </div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#eee9df] bg-[#fbfaf7]/80 px-5 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  confirmLabelBusy?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  confirmLabelBusy,
  cancelLabel = '取消',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => undefined : onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={loading}
          >
            {loading && confirmLabelBusy ? confirmLabelBusy : confirmLabel}
          </Button>
        </>
      }
    >
      {description ? <div className="text-sm leading-7 text-[#5d6675]">{description}</div> : null}
    </Modal>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center px-6 py-12 text-center',
        className,
      )}
    >
      {icon ? (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#ebe6dc] bg-white text-[#8477e8] shadow-[0_10px_30px_rgba(40,35,25,0.06)]">
          {icon}
        </div>
      ) : null}
      <h3 className="font-serif text-lg font-semibold text-[#263140]">{title}</h3>
      {description ? (
        <div className="mt-2 max-w-sm text-sm leading-6 text-[#7b8290]">{description}</div>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  return createPortal(
    <div className="pointer-events-none fixed bottom-20 left-3 right-3 z-[120] flex flex-col items-stretch gap-2 sm:bottom-5 sm:left-auto sm:right-5 sm:w-[360px]">
      {toasts.map((item) => (
        <div
          key={item.id}
          role="status"
          className={cn(
            'pointer-events-auto flex items-start gap-2.5 rounded-2xl border bg-white/95 px-4 py-3 text-sm leading-6 shadow-[0_18px_40px_rgba(25,30,40,0.18)] backdrop-blur animate-rise-in',
            item.tone === 'success' && 'border-[#cce8dc] text-[#195b46]',
            item.tone === 'error' && 'border-[#f5cbd3] text-[#9f1239]',
            item.tone === 'info' && 'border-[#dedacf] text-[#3e4757]',
          )}
        >
          {item.tone === 'success' ? (
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#0f9388]" />
          ) : item.tone === 'error' ? (
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-[#be123c]" />
          ) : (
            <Info size={18} className="mt-0.5 shrink-0 text-[#6f62e8]" />
          )}
          <div className="min-w-0 flex-1">{item.message}</div>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => dismiss(item.id)}
            className="-mr-1 shrink-0 rounded-md p-0.5 text-current/50 hover:bg-black/[0.05] hover:text-current"
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
