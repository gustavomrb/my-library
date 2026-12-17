import { Heart, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  BOOK_FORMAT_LABELS,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  formatHalfStars,
  type Book,
} from '@shared/books';
import { formatExternalRating, formatMetadataProviderLabel } from '@shared/metadata';
import {
  FORMAT_ICONS,
  OWNERSHIP_ICONS,
  OWNERSHIP_ICON_STYLE,
  shouldShowExternalRating,
} from '../lib/book-ui';
import { BookCover } from './BookCover';

interface BookCompactListProps {
  books: Book[];
  ariaLabel: string;
  returnTo?: string;
  onBookOpen?: () => void;
}

export function BookCompactList({
  books,
  ariaLabel,
  returnTo,
  onBookOpen,
}: BookCompactListProps) {
  return (
    <div className="soft-card rounded-[20px] overflow-hidden">
      <ul
        aria-label={ariaLabel}
        data-view-mode="lista"
        className="divide-y divide-[var(--border)]"
      >
        {books.map((book) => {
          const OwnershipIcon = OWNERSHIP_ICONS[book.ownershipStatus];
          const ownershipLabel = OWNERSHIP_STATUS_LABELS[book.ownershipStatus];
          const readingLabel = READING_STATUS_LABELS[book.readingStatus];
          const showUserRating = book.ratingHalfStars !== null;
          const showExternalRating = shouldShowExternalRating(book);

          return (
            <li key={book.id}>
              <Link
                to={`/livros/${book.id}`}
                state={returnTo ? { returnTo } : undefined}
                onClick={onBookOpen}
                className="group flex items-center gap-3 sm:gap-3.5 px-3.5 py-2.5 sm:px-4 sm:py-3 hover:bg-[var(--bg)]/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
              >
                <div className="w-[38px] sm:w-[42px] shrink-0">
                  <BookCover
                    title={book.title}
                    authors={book.authors}
                    coverUrl={book.coverUrl}
                    coverSource={book.coverSource}
                    compact
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-[13.5px] sm:text-[14.5px] font-bold leading-snug text-[var(--ink)] truncate group-hover:text-[var(--accent-dark)] transition-colors">
                    {book.title}
                  </h2>
                  <p className="text-[12px] sm:text-[12.5px] text-[var(--muted)] truncate">
                    {book.authors.join(', ')}
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[var(--muted-soft)]">
                    <span>{readingLabel}</span>
                    {book.readingStatus === 'lendo' && (
                      <span className="font-semibold text-[var(--accent-dark)]">
                        · {book.progressPercent}%
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {book.isFavorite && (
                    <span
                      data-badge="favorite"
                      aria-label="Favorito"
                      title="Favorito"
                      className="text-[var(--accent)]"
                    >
                      <Heart className="w-3.5 h-3.5 fill-current" strokeWidth={2} />
                    </span>
                  )}

                  {showUserRating && book.ratingHalfStars !== null && (
                    <span
                      data-badge="user-rating"
                      aria-label={`Avaliação ${formatHalfStars(book.ratingHalfStars)} estrelas`}
                      title="Sua Avaliação"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--star-bg)] text-[var(--star)] text-[11px] font-bold"
                    >
                      <Star className="w-3 h-3 fill-current" strokeWidth={2} />
                      <span>{formatHalfStars(book.ratingHalfStars)}</span>
                    </span>
                  )}

                  {showExternalRating && book.externalRating !== null && (() => {
                    const sourceLabel = formatMetadataProviderLabel(book.externalRatingSource);
                    const formatted = formatExternalRating(book.externalRating);
                    return (
                      <span
                        data-badge="external-rating"
                        aria-label={
                          sourceLabel
                            ? `Média externa ${formatted} · ${sourceLabel}`
                            : `Média externa ${formatted}`
                        }
                        title={
                          sourceLabel
                            ? `Média externa · ${sourceLabel}`
                            : 'Média externa nas bases'
                        }
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)] text-[10.5px] font-semibold"
                      >
                        <Star className="w-2.5 h-2.5" strokeWidth={2} />
                        <span>{formatted}</span>
                      </span>
                    );
                  })()}

                  {book.formats.length > 0 && (
                    <span
                      className="inline-flex items-center gap-1 text-[var(--muted)]"
                      aria-label={`Formatos: ${book.formats.map((f) => BOOK_FORMAT_LABELS[f]).join(', ')}`}
                    >
                      {book.formats.map((format) => {
                        const FormatIcon = FORMAT_ICONS[format];
                        const formatLabel = BOOK_FORMAT_LABELS[format];
                        return (
                          <span
                            key={format}
                            data-format-icon={format}
                            role="img"
                            aria-label={formatLabel}
                            title={formatLabel}
                            className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[var(--bg)] text-[var(--ink-2)]"
                          >
                            <FormatIcon className="w-3.5 h-3.5" strokeWidth={2} />
                          </span>
                        );
                      })}
                    </span>
                  )}

                  <span
                    data-ownership-icon={book.ownershipStatus}
                    role="img"
                    aria-label={ownershipLabel}
                    title={ownershipLabel}
                    className={[
                      'inline-flex items-center justify-center w-7 h-7 rounded-full shrink-0',
                      OWNERSHIP_ICON_STYLE[book.ownershipStatus],
                    ].join(' ')}
                  >
                    <OwnershipIcon className="w-3.5 h-3.5" strokeWidth={2.2} />
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
