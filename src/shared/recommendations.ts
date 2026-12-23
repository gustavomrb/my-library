import type { Book } from './books.js';
import type { MetadataProvider } from './metadata-providers.js';
import type {
  DismissRecommendationInput,
  UpdateRecommendationItemInput,
} from './recommendations.schemas.js';
import { normalizeSearchText } from './text.js';

export type { DismissRecommendationInput, UpdateRecommendationItemInput };

export const MIN_BOOKS_WITH_SIGNAL = 3;

export const RECOMMENDATION_ITEM_STATUSES = [
  'active',
  'saved_wishlist',
  'saved_read',
] as const;

export type RecommendationItemStatus = (typeof RECOMMENDATION_ITEM_STATUSES)[number];

export interface RecommendationCard {
  id: string;
  title: string;
  authors: string[];
  isbn: string | null;
  language: string | null;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  synopsis: string | null;
  genres: string[];
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  externalProvider?: MetadataProvider | null;
  externalWorkId?: string | null;
  reason: string;
  status: RecommendationItemStatus;
  savedBookId: string | null;
}

export interface BecauseYouReadGroup {
  anchorBookId: string;
  anchorBookTitle: string;
  items: RecommendationCard[];
}

export interface RecommendationsPayload {
  forYou: RecommendationCard[];
  becauseYouRead: BecauseYouReadGroup[];
}

export interface RecommendationsCache {
  id: string;
  generatedAt: string;
  payload: RecommendationsPayload;
  librarySnapshotCount: number;
}

export interface DismissedRecommendation {
  id: string;
  normalizedKey: string;
  title: string;
  authors: string[];
  isbn: string | null;
  dismissedAt: string;
}

export interface GenerateRecommendationsResponse {
  cache: RecommendationsCache;
}

export interface DismissRecommendationResponse {
  dismissed: DismissedRecommendation;
  cache: RecommendationsCache | null;
}

export interface UpdateRecommendationItemResponse {
  item: RecommendationCard;
  cache: RecommendationsCache;
}

export function buildRecommendationKey(title: string, authors: readonly string[]): string {
  const normTitle = normalizeSearchText(title);
  const normFirstAuthor = normalizeSearchText(authors[0] ?? '');
  return `${normTitle}::${normFirstAuthor}`;
}

export function hasRecommendationSignal(
  book: Pick<Book, 'readingStatus' | 'isFavorite' | 'ratingHalfStars'>,
): boolean {
  return (
    book.readingStatus === 'lido' ||
    book.readingStatus === 'lendo' ||
    book.isFavorite ||
    book.ratingHalfStars !== null
  );
}

export function countBooksWithRecommendationSignal(
  books: ReadonlyArray<Pick<Book, 'readingStatus' | 'isFavorite' | 'ratingHalfStars'>>,
): number {
  let count = 0;
  for (const book of books) {
    if (hasRecommendationSignal(book)) {
      count += 1;
    }
  }
  return count;
}

export function hasNewSignalsSinceCache(
  cache: RecommendationsCache | null,
  books: ReadonlyArray<
    Pick<Book, 'readingStatus' | 'isFavorite' | 'ratingHalfStars' | 'updatedAt'>
  >,
): boolean {
  if (!cache) return false;
  const currentSignalCount = countBooksWithRecommendationSignal(books);
  if (currentSignalCount !== cache.librarySnapshotCount) {
    return true;
  }
  const cacheTime = Date.parse(cache.generatedAt);
  if (!Number.isFinite(cacheTime)) return false;
  return books.some((book) => {
    if (!hasRecommendationSignal(book)) return false;
    const updatedTime = Date.parse(book.updatedAt);
    return Number.isFinite(updatedTime) && updatedTime > cacheTime;
  });
}
