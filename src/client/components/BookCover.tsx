import { useState } from 'react';
import type { CoverSource } from '@shared/books';

interface BookCoverProps {
  title: string;
  authors: string[];
  coverUrl: string | null;
  coverSource?: CoverSource;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_STYLES = {
  sm: {
    container: 'p-2.5',
    bar: 'w-3.5 h-[2.5px] mb-1.5',
    title: 'text-[10.5px] leading-[1.15]',
    author: 'text-[8.5px]',
  },
  md: {
    container: 'p-3.5',
    bar: 'w-[22px] h-[3px] mb-2',
    title: 'text-[13.5px] leading-[1.18]',
    author: 'text-[10px]',
  },
  lg: {
    container: 'p-4',
    bar: 'w-[26px] h-[3px] mb-2.5',
    title: 'text-[16px] leading-[1.18]',
    author: 'text-[11px]',
  },
} as const;

export function BookCover({
  title,
  authors,
  coverUrl,
  coverSource = 'typographic',
  size = 'md',
  className = '',
}: BookCoverProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(coverUrl) && coverSource !== 'typographic' && !imageFailed;
  const styles = SIZE_STYLES[size];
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
          loading="lazy"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          data-cover-type="typographic"
          aria-label={`Capa tipográfica de ${title}`}
          className={[
            'h-full w-full flex flex-col justify-between text-left text-[#3D1C28]',
            styles.container,
          ].join(' ')}
          style={{
            background: 'linear-gradient(160deg, #F3DCE4 0%, #E7C1CE 100%)',
          }}
        >
          <div className="min-w-0">
            <div className={['rounded-full bg-[#B84D6A]', styles.bar].join(' ')} />
            <div
              className={[
                'font-display font-bold tracking-[-0.02em] line-clamp-4 break-words',
                styles.title,
              ].join(' ')}
            >
              {title}
            </div>
          </div>
          <div
            className={[
              'font-semibold text-[#753D50] line-clamp-2 break-words',
              styles.author,
            ].join(' ')}
          >
            {authorLabel}
          </div>
        </div>
      )}
    </div>
  );
}
