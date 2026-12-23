import type { ReactNode } from 'react';

export interface StatusBannerProps {
  id?: string;
  tone: 'success' | 'error' | 'info';
  message: string;
  action?: ReactNode;
  className?: string;
}

export function StatusBanner({ id, tone, message, action, className = '' }: StatusBannerProps) {
  const toneClass =
    tone === 'success'
      ? 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[var(--border-success)]'
      : tone === 'info'
        ? 'bg-[var(--soft)] text-[var(--ink-2)] border-[var(--border-strong)]'
        : 'bg-[var(--accent-tint)] text-[var(--danger)] border-[var(--border-danger)]';

  if (action) {
    return (
      <div
        id={id}
        role={tone === 'error' ? 'alert' : 'status'}
        className={[
          'rounded-xl px-3.5 py-2.5 text-[13px] font-medium border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5',
          toneClass,
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span>{message}</span>
        <div className="shrink-0">{action}</div>
      </div>
    );
  }

  return (
    <div
      id={id}
      role={tone === 'error' ? 'alert' : 'status'}
      className={['rounded-xl px-3.5 py-2.5 text-[13px] font-medium border', toneClass, className]
        .filter(Boolean)
        .join(' ')}
    >
      {message}
    </div>
  );
}
