export interface StatusBannerProps {
  tone: 'success' | 'error';
  message: string;
  className?: string;
}

export function StatusBanner({ tone, message, className = '' }: StatusBannerProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={[
        'rounded-xl px-3.5 py-2.5 text-[13px] font-medium border',
        tone === 'success'
          ? 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[rgba(43,110,84,0.16)]'
          : 'bg-[var(--accent-tint)] text-[var(--danger)] border-[rgba(180,55,76,0.16)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {message}
    </div>
  );
}
