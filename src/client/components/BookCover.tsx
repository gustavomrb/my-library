import { useState } from 'react';
import type { CoverSource } from '@shared/books';

interface BookCoverProps {
  title: string;
  authors: string[];
  coverUrl: string | null;
  coverSource?: CoverSource;
  compact?: boolean;
  priority?: boolean;
  className?: string;
}

export function BookCover({
  title,
  authors,
  coverUrl,
  coverSource = 'typographic',
  compact = false,
  priority = false,
  className = '',
}: BookCoverProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageFailed = failedUrl !== null && failedUrl === coverUrl;
  const showImage = Boolean(coverUrl) && coverSource !== 'typographic' && !imageFailed;
  const authorLabel = authors.join(', ');

  return (
    <div
      className={[
        'relative aspect-[2/3] w-full overflow-hidden rounded-[var(--radius-cover)] shadow-[var(--shadow-cover)] select-none',
        className,
      ].join(' ')}
    >
      {showImage && coverUrl ? (
        <img
          src={coverUrl}
          alt={`Capa de ${title}`}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : undefined}
          onError={() => setFailedUrl(coverUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          role="img"
          data-cover-type="typographic"
          aria-label={`Capa tipográfica de ${title}`}
          className={[
            'h-full w-full flex flex-col justify-between text-left text-[var(--cover-ink)]',
            compact ? 'p-1.5' : 'p-3 sm:p-3.5',
          ].join(' ')}
          style={{
            background: 'linear-gradient(160deg, var(--cover-from) 0%, var(--cover-to) 100%)',
          }}
        >
          <div aria-hidden="true" className="min-w-0">
            <div
              className={
                compact
                  ? 'w-2.5 h-[2px] mb-1 rounded-full bg-[var(--accent)]'
                  : 'w-[22px] h-[3px] mb-2 rounded-full bg-[var(--accent)]'
              }
            />
            <div
              className={
                compact
                  // impeccable-disable-next-line design-system-font-size -- intentional miniature typographic cover artwork (aria-hidden; accessible name on role="img")
                  ? 'font-display text-[7px] leading-[1.15] font-bold tracking-[-0.01em] line-clamp-3 break-words'
                  : 'font-display text-[12px] sm:text-[13px] leading-[1.18] font-bold tracking-[-0.02em] line-clamp-4 break-words'
              }
            >
              {title}
            </div>
          </div>
          {!compact && (
            <div
              aria-hidden="true"
              // impeccable-disable-next-line design-system-font-size -- intentional miniature typographic cover artwork (aria-hidden; accessible name on role="img")
              className="text-[9.5px] sm:text-[10px] font-semibold text-[var(--cover-author)] line-clamp-2 break-words"
            >
              {authorLabel}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
