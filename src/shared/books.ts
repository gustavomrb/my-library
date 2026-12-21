import type { AccountProfile } from './account.js';
import type { CreateBookInput, UpdateBookInput } from './books.schemas.js';
import type { MetadataProvider } from './metadata-providers.js';
import type { Note } from './notes.js';
import type {
  DismissedRecommendation,
  RecommendationsCache,
} from './recommendations.js';
import type { Series, SeriesKnownVolume } from './series.js';
import type { BookShelf, Shelf } from './shelves.js';

export type { CreateBookInput, UpdateBookInput };

export const OWNERSHIP_STATUSES = ['no_acervo', 'lista_de_desejos', 'nao_possuo'] as const;
export type OwnershipStatus = (typeof OWNERSHIP_STATUSES)[number];

export const OWNERSHIP_STATUS_LABELS: Record<OwnershipStatus, string> = {
  no_acervo: 'No acervo',
  lista_de_desejos: 'Lista de desejos',
  nao_possuo: 'Não possuo',
};

export const READING_STATUSES = [
  'nao_iniciado',
  'lendo',
  'pausado',
  'lido',
  'abandonado',
] as const;
export type ReadingStatus = (typeof READING_STATUSES)[number];

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  nao_iniciado: 'Não iniciado',
  lendo: 'Lendo',
  pausado: 'Pausado',
  lido: 'Lido',
  abandonado: 'Abandonado',
};

export const BOOK_FORMATS = ['fisico', 'ebook', 'audiobook'] as const;
export type BookFormat = (typeof BOOK_FORMATS)[number];

export const BOOK_FORMAT_LABELS: Record<BookFormat, string> = {
  fisico: 'Físico',
  ebook: 'E-book',
  audiobook: 'Audiobook',
};

export const COVER_SOURCES = ['typographic', 'external', 'upload'] as const;
export type CoverSource = (typeof COVER_SOURCES)[number];

export const ABANDONMENT_REASONS = [
  'nao_me_prendeu',
  'escrita_ou_ritmo',
  'nao_e_meu_estilo',
  'gatilho_ou_tema_pesado',
  'momento_errado',
  'outro',
] as const;
export type AbandonmentReason = (typeof ABANDONMENT_REASONS)[number];

export const ABANDONMENT_REASON_LABELS: Record<AbandonmentReason, string> = {
  nao_me_prendeu: 'Não me prendeu',
  escrita_ou_ritmo: 'Escrita ou ritmo',
  nao_e_meu_estilo: 'Não é meu estilo',
  gatilho_ou_tema_pesado: 'Gatilho ou tema pesado',
  momento_errado: 'Momento errado',
  outro: 'Outro',
};

export function canRateReadingStatus(status: ReadingStatus): boolean {
  return status !== 'nao_iniciado';
}

export function canFavoriteReadingStatus(status: ReadingStatus): boolean {
  return status === 'lendo' || status === 'pausado' || status === 'lido';
}

export function hasEvaluationOrFavorite(book: {
  ratingHalfStars: number | null;
  impressionText: string | null;
  isFavorite: boolean;
}): boolean {
  return (
    book.ratingHalfStars !== null ||
    (book.impressionText !== null && book.impressionText.trim().length > 0) ||
    book.isFavorite
  );
}

export function formatHalfStars(halfStars: number): string {
  return (halfStars / 2).toFixed(1).replace('.', ',');
}

export function getLocalTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface IsoDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export function isRealCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1000 || year > 9999) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function parseIsoDateParts(iso: string | null | undefined): IsoDateParts | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [yearStr, monthStr, dayStr] = iso.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!isRealCalendarDate(year, month, day)) return null;
  return { year, month, day };
}

export const FICTION_BASE_GENRES = [
  'Romance',
  'Fantasia',
  'Ficção científica',
  'Aventura',
  'Suspense e Mistério',
  'Terror',
  'Ficção histórica',
  'Ficção literária',
  'Clássico',
  'Humor',
  'Jovem adulto (YA)',
  'Infanto Juvenil',
  'LGBTQ+',
  'Contos e Crônicas',
  'Poesia',
  'Quadrinhos e Mangás',
] as const;

export const NONFICTION_BASE_GENRES = [
  'Não-ficção',
  'Biografia e Memórias',
  'História',
  'True Crime',
  'Ciência',
  'Filosofia',
  'Política e Sociedade',
  'Psicologia',
  'Autoajuda',
  'Negócios e Finanças',
  'Tecnologia',
  'Religião e Espiritualidade',
  'Artes e Cultura',
] as const;

export const BASE_GENRES = [
  ...FICTION_BASE_GENRES,
  ...NONFICTION_BASE_GENRES,
] as const;
export type BaseGenre = (typeof BASE_GENRES)[number];

export const BASE_GENRE_GROUPS = [
  { id: 'fiction', label: 'Ficção', genres: FICTION_BASE_GENRES },
  { id: 'nonfiction', label: 'Não-ficção', genres: NONFICTION_BASE_GENRES },
] as const;

export function deduplicateStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase('pt-BR');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface NormalizedProgress {
  currentPage: number | null;
  progressPercent: number;
}

export function normalizeProgressFromPage(
  currentPage: number,
  totalPages: number,
): NormalizedProgress {
  const safePage = clamp(Math.round(currentPage), 0, totalPages);
  const progressPercent = clamp(Math.round((safePage / totalPages) * 100), 0, 100);
  return { currentPage: safePage, progressPercent };
}

export function normalizeProgressFromPercent(
  progressPercent: number,
  totalPages: number | null,
): NormalizedProgress {
  const safePercent = clamp(Math.round(progressPercent), 0, 100);
  if (totalPages === null || totalPages <= 0) {
    return { currentPage: null, progressPercent: safePercent };
  }
  const currentPage = clamp(Math.round((safePercent / 100) * totalPages), 0, totalPages);
  return { currentPage, progressPercent: safePercent };
}

export interface Book {
  id: string;
  title: string;
  authors: string[];
  isbn: string | null;
  language: string | null;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  synopsis: string | null;
  formats: BookFormat[];
  genres: string[];
  seriesId: string | null;
  seriesVolume: number | null;
  coverUrl: string | null;
  coverSource: CoverSource;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  ownershipStatus: OwnershipStatus;
  readingStatus: ReadingStatus;
  currentPage: number | null;
  progressPercent: number;
  startedAt: string | null;
  finishedAt: string | null;
  ratingHalfStars: number | null;
  impressionText: string | null;
  isFavorite: boolean;
  abandonmentReason: AbandonmentReason | null;
  abandonmentNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookResponse {
  book: Book;
}

export interface BootstrapResponse {
  books: Book[];
  notes: Note[];
  shelves: Shelf[];
  bookShelves: BookShelf[];
  series: Series[];
  seriesKnownVolumes: SeriesKnownVolume[];
  recommendationsCache: RecommendationsCache | null;
  dismissedRecommendations: DismissedRecommendation[];
  profile: AccountProfile;
  syncedAt: string;
}

export interface DeleteBookResponse {
  deletedId: string;
}
