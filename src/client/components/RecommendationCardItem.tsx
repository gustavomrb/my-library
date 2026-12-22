import {
  BookCheck,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { RecommendationCard } from '@shared/recommendations';
import { BookCover } from './BookCover';
import { ExternalRatingBadge } from './ExternalBookResultCard';

interface RecommendationCardItemProps {
  card: RecommendationCard;
  busy: boolean;
  onSaveWishlist: (card: RecommendationCard) => void;
  onOpenAlreadyRead: (card: RecommendationCard) => void;
  onDismiss: (card: RecommendationCard) => void;
}

export function RecommendationCardItem({
  card,
  busy,
  onSaveWishlist,
  onOpenAlreadyRead,
  onDismiss,
}: RecommendationCardItemProps) {
  const [synopsisExpanded, setSynopsisExpanded] = useState(false);

  return (
    <article
      data-recommendation-card={card.id}
      className="soft-card rounded-[22px] p-4 sm:p-5 flex flex-col gap-3.5"
    >
      <div className="flex gap-3.5 items-start">
        <div className="w-[74px] sm:w-[82px] shrink-0">
          <BookCover
            title={card.title}
            authors={card.authors}
            coverUrl={card.coverUrl}
            coverSource={card.coverUrl ? 'external' : 'typographic'}
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-[15px] font-bold leading-snug tracking-[-0.015em] text-[var(--ink)] break-words">
              {card.title}
            </h3>
            {card.externalRating !== null && (
              <ExternalRatingBadge
                rating={card.externalRating}
                count={card.externalRatingsCount}
                source={card.externalRatingSource}
                showSource
              />
            )}
          </div>

          <p className="text-[13px] font-medium text-[var(--muted)] leading-snug">
            {card.authors.join(', ')}
          </p>

          {card.genres.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {card.genres.slice(0, 2).map((genre) => (
                <span
                  key={genre}
                  className="rounded-full bg-[var(--soft)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-2)]"
                >
                  {genre}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="text-[14px] leading-relaxed text-[var(--ink-2)] bg-[var(--bg)] rounded-[14px] px-3.5 py-2.5">
        {card.reason}
      </p>

      {card.synopsis && (
        <div>
          <button
            type="button"
            onClick={() => setSynopsisExpanded((prev) => !prev)}
            aria-expanded={synopsisExpanded}
            className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline transition-colors cursor-pointer"
          >
            {synopsisExpanded ? (
              <>
                Ocultar sinopse
                <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Ver sinopse
                <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
              </>
            )}
          </button>

          {synopsisExpanded && (
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)] whitespace-pre-line">
              {card.synopsis}
            </p>
          )}
        </div>
      )}

      <div className="mt-auto pt-1 flex flex-wrap items-center gap-2">
        {card.status === 'saved_wishlist' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full rounded-[14px] bg-[var(--desejos-bg)] px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--desejos-fg)]">
              <BookmarkCheck aria-hidden="true" className="w-4 h-4" />
              Salvo na Lista de desejos
            </span>
            {card.savedBookId && (
              <Link
                to={`/livros/${card.savedBookId}`}
                className="inline-flex items-center min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline"
              >
                Abrir ficha
              </Link>
            )}
          </div>
        ) : card.status === 'saved_read' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full rounded-[14px] bg-[var(--acervo-bg)] px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--acervo-fg)]">
              <BookCheck aria-hidden="true" className="w-4 h-4" />
              Registrado como Lido
            </span>
            {card.savedBookId && (
              <Link
                to={`/livros/${card.savedBookId}`}
                className="inline-flex items-center min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--acervo-fg)] hover:underline"
              >
                Abrir ficha
              </Link>
            )}
          </div>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSaveWishlist(card)}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 rounded-xl bg-[var(--desejos-bg)] text-[var(--desejos-fg)] border border-[var(--accent)]/20 px-4 md:px-3.5 py-2 text-[13px] font-semibold hover:bg-[var(--soft-hover)] transition-colors cursor-pointer disabled:opacity-60"
            >
              <BookmarkPlus aria-hidden="true" className="w-3.5 h-3.5" />
              Lista de desejos
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onOpenAlreadyRead(card)}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 rounded-xl bg-[var(--soft)] text-[var(--accent-dark)] px-4 md:px-3.5 py-2 text-[13px] font-semibold hover:bg-[var(--soft-hover)] transition-colors cursor-pointer disabled:opacity-60"
            >
              <BookCheck aria-hidden="true" className="w-3.5 h-3.5" />
              Já li
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onDismiss(card)}
              className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 rounded-xl px-3 md:px-2.5 py-2 text-[12px] font-medium text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] transition-colors cursor-pointer disabled:opacity-60 ml-auto"
            >
              <X aria-hidden="true" className="w-3.5 h-3.5" />
              Não tenho interesse
            </button>
          </>
        )}
      </div>
    </article>
  );
}
