import { useState } from 'react';
import type { CoverSource } from '@shared/books';

interface BookCoverProps {
  title: string;
  authors: string[];
  coverUrl: string | null;
  coverSource?: CoverSource;
  className?: string;
}

export function BookCover({
  title,
  authors,
  coverUrl,
  coverSource = 'typographic',
  className = '',
}: BookCoverProps) {
  const [imageFailed, setImageFailed] = useState(false);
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
          loading="lazy"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          data-cover-type="typographic"
          aria-label={`Capa tipográfica de ${title}`}
          className="h-full w-full p-3 sm:p-3.5 flex flex-col justify-between text-left text-[#3D1C28]"
          style={{
            background: 'linear-gradient(160deg, #F3DCE4 0%, #E7C1CE 100%)',
          }}
        >
          <div className="min-w-0">
            <div className="w-[22px] h-[3px] mb-2 rounded-full bg-[var(--accent)]" />
            <div className="font-display text-[12px] sm:text-[13.5px] leading-[1.18] font-bold tracking-[-0.02em] line-clamp-4 break-words">
              {title}
            </div>
          </div>
          <div className="text-[9.5px] sm:text-[10px] font-semibold text-[#753D50] line-clamp-2 break-words">
            {authorLabel}
          </div>
        </div>
      )}
    </div>
  );
}
