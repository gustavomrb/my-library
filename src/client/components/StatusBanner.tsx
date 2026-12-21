export interface StatusBannerProps {
  tone: 'success' | 'error' | 'info';
  message: string;
  className?: string;
}

export function StatusBanner({ tone, message, className = '' }: StatusBannerProps) {
  const toneClass =
    tone === 'success'
      ? 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[var(--border-success)]'
      : tone === 'info'
        ? 'bg-[var(--soft)] text-[var(--ink-2)] border-[var(--border-strong)]'
        : 'bg-[var(--accent-tint)] text-[var(--danger)] border-[var(--border-danger)]';

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={['rounded-xl px-3.5 py-2.5 text-[13px] font-medium border', toneClass, className]
        .filter(Boolean)
        .join(' ')}
    >
      {message}
    </div>
  );
}
