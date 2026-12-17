import { Heart, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatHalfStars, type Book } from '@shared/books';
import { formatExternalRating, formatMetadataProviderLabel } from '@shared/metadata';
import { shouldShowExternalRating } from '../lib/book-ui';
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
      className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5"
    >
      {books.map((book) => {
        const showUserRating = book.ratingHalfStars !== null;
        const showExternalRating = shouldShowExternalRating(book);
        const showProgressBar = book.readingStatus === 'lendo';

        return (
          <li key={book.id}>
            <Link
              to={`/livros/${book.id}`}
              state={returnTo ? { returnTo } : undefined}
              onClick={onBookOpen}
              className="group block space-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-2xl"
            >
              <div className="relative transition-transform duration-150 group-hover:-translate-y-0.5 rounded-[var(--radius-cover)] overflow-hidden">
                <BookCover
                  title={book.title}
                  authors={book.authors}
                  coverUrl={book.coverUrl}
                  coverSource={book.coverSource}
                />

                {book.isFavorite && (
                  <span
                    data-badge="favorite"
                    aria-label="Favorito"
                    title="Favorito"
                    className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-[#1D1619]/60 backdrop-blur-md text-[#FF85A5] grid place-items-center shadow-sm"
                  >
                    <Heart className="w-3.5 h-3.5 fill-current" strokeWidth={2} />
                  </span>
                )}

                {showUserRating && book.ratingHalfStars !== null && (
                  <span
                    data-badge="user-rating"
                    aria-label={`Avaliação ${formatHalfStars(book.ratingHalfStars)} estrelas`}
                    title="Sua Avaliação"
                    className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#1D1619]/75 backdrop-blur-md text-[#FFD166] text-[10.5px] font-bold leading-none shadow-sm"
                  >
                    <Star className="w-2.5 h-2.5 fill-current shrink-0" strokeWidth={2} />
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
                      className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-white/82 backdrop-blur-md text-[var(--muted)] border border-black/10 text-[10px] font-semibold leading-none shadow-sm"
                    >
                      <Star className="w-2.5 h-2.5 shrink-0" strokeWidth={2} />
                      <span>{formatted}</span>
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
                    className="absolute bottom-0 inset-x-0 h-[4px] bg-black/30"
                  >
                    <div
                      className="h-full bg-[var(--accent)] transition-[width] duration-200"
                      style={{ width: `${book.progressPercent}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-0.5 px-0.5">
                <h2 className="font-display text-[13px] sm:text-[13.5px] font-bold leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--accent-dark)] transition-colors">
                  {book.title}
                </h2>
                <p className="text-[11.5px] sm:text-[12px] text-[var(--muted)] line-clamp-1">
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
