export interface StatusBannerProps {
  tone: 'success' | 'error' | 'info';
  message: string;
  className?: string;
}

export function StatusBanner({ tone, message, className = '' }: StatusBannerProps) {
  const toneClass =
    tone === 'success'
      ? 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[rgba(43,110,84,0.16)]'
      : tone === 'info'
        ? 'bg-[var(--soft)] text-[var(--ink-2)] border-[var(--border-strong)]'
        : 'bg-[var(--accent-tint)] text-[var(--danger)] border-[rgba(180,55,76,0.16)]';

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
