import {
  BookCheck,
  BookMinus,
  BookOpen,
  Bookmark,
  Headphones,
  Tablet,
} from 'lucide-react';
import type { Book, BookFormat, OwnershipStatus } from '@shared/books';
import { hasBookEvaluation } from '@shared/library-query';
import {
  formatExternalRating,
  formatMetadataProviderLabel,
  type MetadataProvider,
} from '@shared/metadata';

export function shouldShowExternalRating(
  book: Pick<Book, 'ratingHalfStars' | 'impressionText' | 'readingStatus' | 'externalRating'>,
): boolean {
  return (
    !hasBookEvaluation(book) &&
    book.readingStatus !== 'lendo' &&
    book.externalRating !== null
  );
}

export function getCompactExternalRatingBadgeLabels(
  rating: number,
  source: MetadataProvider | null | undefined,
): { formatted: string; ariaLabel: string; title: string } {
  const formatted = formatExternalRating(rating);
  const sourceLabel = formatMetadataProviderLabel(source);
  return {
    formatted,
    ariaLabel: sourceLabel
      ? `Média externa ${formatted} · ${sourceLabel}`
      : `Média externa ${formatted}`,
    title: sourceLabel ? `Média externa · ${sourceLabel}` : 'Média externa nas bases',
  };
}

export const OWNERSHIP_PILL_STYLE: Record<OwnershipStatus, string> = {
  no_acervo: 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[var(--acervo-fg)]/25',
  lista_de_desejos: 'bg-[var(--desejos-bg)] text-[var(--desejos-fg)] border-[var(--desejos-fg)]/25',
  nao_possuo: 'bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)] border-[var(--naopossuo-fg)]/25',
};

export const OWNERSHIP_ICON_STYLE: Record<OwnershipStatus, string> = {
  no_acervo: 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)]',
  lista_de_desejos: 'bg-[var(--desejos-bg)] text-[var(--desejos-fg)]',
  nao_possuo: 'bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)]',
};

export const OWNERSHIP_ICONS: Record<OwnershipStatus, typeof BookCheck> = {
  no_acervo: BookCheck,
  lista_de_desejos: Bookmark,
  nao_possuo: BookMinus,
};

export const FORMAT_ICONS: Record<BookFormat, typeof BookOpen> = {
  fisico: BookOpen,
  ebook: Tablet,
  audiobook: Headphones,
};
