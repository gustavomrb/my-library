import { Heart, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatHalfStars, type Book } from '@shared/books';
import {
  getCompactExternalRatingBadgeLabels,
  shouldShowExternalRating,
} from '../lib/book-ui';
import { BookCover } from './BookCover';

interface BookGridProps {
  books: Book[];
  ariaLabel: string;
  returnTo?: string;
  onBookOpen?: () => void;
}

export function BookGrid({ books, ariaLabel, returnTo, onBookOpen }: BookGridProps) {
  return (
    <ul
      aria-label={ariaLabel}
      data-view-mode="grade"
      className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-5"
    >
      {books.map((book) => {
        const showUserRating = book.ratingHalfStars !== null;
        const showExternalRating = shouldShowExternalRating(book);
        const showProgressBar = book.readingStatus === 'lendo';

        return (
          <li key={book.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_260px]">
            <Link
              to={`/livros/${book.id}`}
              state={returnTo ? { returnTo } : undefined}
              onClick={onBookOpen}
              className="group block space-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-2xl"
            >
              <div className="relative book-cover-lift rounded-[var(--radius-cover)] overflow-hidden">
                <BookCover
                  title={book.title}
                  authors={book.authors}
                  coverUrl={book.coverUrl}
                  coverSource={book.coverSource}
                />

                {book.isFavorite && (
                  <span
                    role="img"
                    data-badge="favorite"
                    aria-label="Favorito"
                    title="Favorito"
                    className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-[var(--badge-favorite-bg)] text-[var(--badge-favorite-fg)] grid place-items-center shadow-[var(--shadow-badge)]"
                  >
                    <Heart aria-hidden="true" className="w-3.5 h-3.5 fill-current" strokeWidth={2} />
                  </span>
                )}

                {showUserRating && book.ratingHalfStars !== null && (
                  <span
                    role="img"
                    data-badge="user-rating"
                    aria-label={`Avaliação ${formatHalfStars(book.ratingHalfStars)} estrelas`}
                    title="Sua Avaliação"
                    className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--badge-dark-bg)] text-[var(--badge-star-fg)] text-[12px] font-bold leading-none tabular-nums shadow-[var(--shadow-badge)]"
                  >
                    <Star aria-hidden="true" className="w-2.5 h-2.5 fill-current shrink-0" strokeWidth={2} />
                    <span aria-hidden="true">{formatHalfStars(book.ratingHalfStars)}</span>
                  </span>
                )}

                {showExternalRating && book.externalRating !== null && (() => {
                  const badge = getCompactExternalRatingBadgeLabels(
                    book.externalRating,
                    book.externalRatingSource,
                  );
                  return (
                    <span
                      role="img"
                      data-badge="external-rating"
                      aria-label={badge.ariaLabel}
                      title={badge.title}
                      className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--surface)] text-[var(--muted)] border border-[var(--border-strong)] text-[12px] font-semibold leading-none tabular-nums shadow-[var(--shadow-badge)]"
                    >
                      <Star aria-hidden="true" className="w-2.5 h-2.5 shrink-0" strokeWidth={2} />
                      <span aria-hidden="true">{badge.formatted}</span>
                    </span>
                  );
                })()}

                {showProgressBar && (
                  <div
                    data-badge="reading-progress"
                    role="progressbar"
                    aria-label={`Progresso de leitura: ${book.progressPercent}%`}
                    aria-valuenow={book.progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="absolute bottom-0 inset-x-0 h-[4px] bg-[var(--cover-progress-track)]"
                  >
                    <div
                      className="progress-transition h-full w-full origin-left bg-[var(--accent)] transition-transform duration-200"
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(100, book.progressPercent)) / 100})`,
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-0.5 px-0.5">
                <h2 className="font-display text-[13px] sm:text-[14px] font-bold leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--accent-dark)] transition-colors">
                  {book.title}
                </h2>
                <p className="text-[12px] text-[var(--muted)] line-clamp-1">
                  {book.authors.join(', ')}
                </p>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
