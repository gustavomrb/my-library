import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ToastProps {
  tone: 'success' | 'error' | 'info';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  /** Duration in ms before auto-dismissing. Set to 0 to disable. Errors never auto-dismiss by default. */
  autoHideMs?: number;
}

export function Toast({
  tone,
  message,
  actionLabel,
  onAction,
  onDismiss,
  autoHideMs,
}: ToastProps) {
  const effectiveAutoHideMs =
    autoHideMs !== undefined ? autoHideMs : tone === 'error' ? 0 : actionLabel ? 6500 : 4500;
  const [paused, setPaused] = useState(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (effectiveAutoHideMs <= 0 || paused) return;
    const timer = window.setTimeout(() => {
      onDismissRef.current();
    }, effectiveAutoHideMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [tone, message, actionLabel, effectiveAutoHideMs, paused]);

  if (typeof document === 'undefined') {
    return null;
  }

  const iconClass =
    tone === 'success'
      ? 'text-[var(--acervo-fg)] bg-[var(--acervo-bg)]'
      : tone === 'info'
        ? 'text-[var(--accent-dark)] bg-[var(--soft)]'
        : 'text-[var(--danger)] bg-[var(--accent-tint)]';

  const borderClass =
    tone === 'success'
      ? 'border-[var(--border-success)]'
      : tone === 'info'
        ? 'border-[var(--border-strong)]'
        : 'border-[var(--border-danger)]';

  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;

  return createPortal(
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      data-testid="floating-toast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      className={[
        'fixed left-1/2 -translate-x-1/2 md:left-auto md:translate-x-0 md:right-6 z-50',
        'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-6',
        'w-[calc(100vw-2rem)] sm:w-auto sm:min-w-[280px] max-w-[440px]',
        'flex items-center gap-3 rounded-2xl bg-[var(--surface)] border px-3.5 py-3',
        'shadow-[var(--shadow-popover)] text-[var(--ink)]',
        borderClass,
      ].join(' ')}
    >
      <span
        aria-hidden="true"
        className={['w-8 h-8 rounded-xl grid place-items-center shrink-0', iconClass].join(' ')}
      >
        <Icon className="w-4 h-4" strokeWidth={2.2} />
      </span>

      <p className="flex-1 min-w-0 text-[13px] font-medium leading-snug text-[var(--ink-2)]">
        {message}
      </p>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center justify-center min-h-[44px] md:min-h-[32px] px-3 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}

      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={onDismiss}
        className="w-11 h-11 md:w-7 md:h-7 -my-1.5 -mr-1.5 md:my-0 md:mr-0 rounded-full text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer"
      >
        <X aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.2} />
      </button>
    </div>,
    document.body,
  );
}
