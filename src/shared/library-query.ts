import {
  BOOK_FORMATS,
  OWNERSHIP_STATUSES,
  READING_STATUSES,
  type Book,
  type BookFormat,
  type OwnershipStatus,
  type ReadingStatus,
} from './books.js';
import { normalizeSearchText } from './text.js';

export const LIBRARY_SECTIONS = [
  'todos',
  'acervo',
  'lista_de_desejos',
  'prateleiras',
  'series',
] as const;
export type LibrarySection = (typeof LIBRARY_SECTIONS)[number];

export const LIBRARY_VIEW_MODES = ['grade', 'lista'] as const;
export type LibraryViewMode = (typeof LIBRARY_VIEW_MODES)[number];

export const LIBRARY_SORT_KEYS = [
  'recent_added',
  'recent_read',
  'highest_rated',
  'title_asc',
  'author_asc',
] as const;
export type LibrarySortKey = (typeof LIBRARY_SORT_KEYS)[number];

export const LIBRARY_SORT_OPTIONS: readonly { key: LibrarySortKey; label: string }[] = [
  { key: 'recent_added', label: 'Adicionados recentemente' },
  { key: 'recent_read', label: 'Lidos recentemente' },
  { key: 'highest_rated', label: 'Melhor avaliados' },
  { key: 'title_asc', label: 'Título (A–Z)' },
  { key: 'author_asc', label: 'Autor (A–Z)' },
];

export const RATING_FILTER_OPTIONS = [
  { key: 'com_avaliacao', label: 'Com avaliação' },
  { key: 'sem_avaliacao', label: 'Sem avaliação' },
  { key: 'quatro_ou_mais', label: '4★ ou mais' },
] as const;
export type RatingFilterOption = (typeof RATING_FILTER_OPTIONS)[number]['key'];

export interface LibraryFilters {
  ownershipStatuses: OwnershipStatus[];
  readingStatuses: ReadingStatus[];
  genres: string[];
  formats: BookFormat[];
  shelfIds: string[];
  favoritesOnly: boolean;
  ratingFilters: RatingFilterOption[];
}

export const EMPTY_LIBRARY_FILTERS: LibraryFilters = {
  ownershipStatuses: [],
  readingStatuses: [],
  genres: [],
  formats: [],
  shelfIds: [],
  favoritesOnly: false,
  ratingFilters: [],
};

export interface LibraryQueryState {
  section: LibrarySection;
  query: string;
  filters: LibraryFilters;
  sort: LibrarySortKey;
  viewMode: LibraryViewMode;
}

export function createEmptyLibraryFilters(): LibraryFilters {
  return {
    ownershipStatuses: [],
    readingStatuses: [],
    genres: [],
    formats: [],
    shelfIds: [],
    favoritesOnly: false,
    ratingFilters: [],
  };
}

function stripNonAlphanumeric(value: string): string {
  return value.replace(/[^0-9a-zA-Z]/g, '').toLowerCase();
}

export function matchesBookSearch(book: Book, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;

  const textHaystack = normalizeSearchText(`${book.title} ${book.authors.join(' ')}`);
  if (textHaystack.includes(normalizedQuery)) {
    return true;
  }

  if (book.isbn) {
    if (normalizeSearchText(book.isbn).includes(normalizedQuery)) {
      return true;
    }
    const compactQuery = stripNonAlphanumeric(query);
    if (compactQuery.length > 0 && stripNonAlphanumeric(book.isbn).includes(compactQuery)) {
      return true;
    }
  }

  return false;
}

export function hasBookEvaluation(
  book: Pick<Book, 'ratingHalfStars' | 'impressionText'>,
): boolean {
  return (
    book.ratingHalfStars !== null ||
    (book.impressionText !== null && book.impressionText.trim().length > 0)
  );
}

function matchesRatingFilter(book: Book, option: RatingFilterOption): boolean {
  switch (option) {
    case 'com_avaliacao':
      return hasBookEvaluation(book);
    case 'sem_avaliacao':
      return !hasBookEvaluation(book);
    case 'quatro_ou_mais':
      return book.ratingHalfStars !== null && book.ratingHalfStars >= 8;
  }
}

export function countActiveFilters(filters: LibraryFilters, includeOwnership: boolean): number {
  return (
    (includeOwnership ? filters.ownershipStatuses.length : 0) +
    filters.readingStatuses.length +
    filters.genres.length +
    filters.formats.length +
    filters.shelfIds.length +
    (filters.favoritesOnly ? 1 : 0) +
    filters.ratingFilters.length
  );
}

export function hasActiveFilters(filters: LibraryFilters, includeOwnership: boolean): boolean {
  return countActiveFilters(filters, includeOwnership) > 0;
}

export interface FilterLibraryBooksOptions {
  section?: LibrarySection;
  query: string;
  filters: LibraryFilters;
  shelfIdsByBookId: Map<string, Set<string>>;
}

export function filterLibraryBooks(
  books: Book[],
  { section = 'todos', query, filters, shelfIdsByBookId }: FilterLibraryBooksOptions,
): Book[] {
  if (section === 'prateleiras' || section === 'series') {
    return [];
  }

  const normalizedGenres =
    filters.genres.length > 0
      ? new Set(filters.genres.map((genre) => normalizeSearchText(genre)))
      : null;

  return books.filter((book) => {
    if (section === 'acervo' && book.ownershipStatus !== 'no_acervo') {
      return false;
    }
    if (section === 'lista_de_desejos' && book.ownershipStatus !== 'lista_de_desejos') {
      return false;
    }

    if (!matchesBookSearch(book, query)) {
      return false;
    }

    if (
      section === 'todos' &&
      filters.ownershipStatuses.length > 0 &&
      !filters.ownershipStatuses.includes(book.ownershipStatus)
    ) {
      return false;
    }

    if (
      filters.readingStatuses.length > 0 &&
      !filters.readingStatuses.includes(book.readingStatus)
    ) {
      return false;
    }

    if (
      normalizedGenres &&
      !book.genres.some((genre) => normalizedGenres.has(normalizeSearchText(genre)))
    ) {
      return false;
    }

    if (
      filters.formats.length > 0 &&
      !book.formats.some((format) => filters.formats.includes(format))
    ) {
      return false;
    }

    if (filters.shelfIds.length > 0) {
      const bookShelfIds = shelfIdsByBookId.get(book.id);
      if (!bookShelfIds || !filters.shelfIds.some((shelfId) => bookShelfIds.has(shelfId))) {
        return false;
      }
    }

    if (filters.favoritesOnly && !book.isFavorite) {
      return false;
    }

    if (
      filters.ratingFilters.length > 0 &&
      !filters.ratingFilters.some((option) => matchesRatingFilter(book, option))
    ) {
      return false;
    }

    return true;
  });
}

function compareTextPtBr(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });
}

function compareIsoDesc(a: string, b: string): number {
  return b.localeCompare(a);
}

function recentReadPriority(book: Book): number {
  if (book.finishedAt !== null) return 0;
  if (book.readingStatus === 'lido') return 1;
  return 2;
}

export function sortLibraryBooks(books: Book[], sort: LibrarySortKey): Book[] {
  const copy = [...books];

  copy.sort((a, b) => {
    switch (sort) {
      case 'recent_added': {
        const byCreated = compareIsoDesc(a.createdAt, b.createdAt);
        return byCreated !== 0 ? byCreated : compareTextPtBr(a.title, b.title);
      }

      case 'recent_read': {
        const groupDiff = recentReadPriority(a) - recentReadPriority(b);
        if (groupDiff !== 0) return groupDiff;
        if (a.finishedAt !== null && b.finishedAt !== null) {
          const byFinished = compareIsoDesc(a.finishedAt, b.finishedAt);
          if (byFinished !== 0) return byFinished;
          return compareIsoDesc(a.updatedAt, b.updatedAt);
        }
        if (a.readingStatus === 'lido' && b.readingStatus === 'lido') {
          return compareIsoDesc(a.updatedAt, b.updatedAt);
        }
        const byCreated = compareIsoDesc(a.createdAt, b.createdAt);
        return byCreated !== 0 ? byCreated : compareTextPtBr(a.title, b.title);
      }

      case 'highest_rated': {
        const aHas = a.ratingHalfStars !== null;
        const bHas = b.ratingHalfStars !== null;
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (a.ratingHalfStars !== null && b.ratingHalfStars !== null) {
          const diff = b.ratingHalfStars - a.ratingHalfStars;
          if (diff !== 0) return diff;
          if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
          return compareTextPtBr(a.title, b.title);
        }
        const byCreated = compareIsoDesc(a.createdAt, b.createdAt);
        return byCreated !== 0 ? byCreated : compareTextPtBr(a.title, b.title);
      }

      case 'title_asc':
        return compareTextPtBr(a.title, b.title);

      case 'author_asc': {
        const byAuthor = compareTextPtBr(a.authors[0] ?? '', b.authors[0] ?? '');
        return byAuthor !== 0 ? byAuthor : compareTextPtBr(a.title, b.title);
      }
    }
  });

  return copy;
}

export function collectLibraryGenres(books: Book[]): string[] {
  const seen = new Map<string, string>();
  for (const book of books) {
    for (const genre of book.genres) {
      const trimmed = genre.trim();
      if (!trimmed) continue;
      const key = normalizeSearchText(trimmed);
      if (!seen.has(key)) {
        seen.set(key, trimmed);
      }
    }
  }
  return Array.from(seen.values()).sort(compareTextPtBr);
}

function parseEnumList<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T[] {
  const allowedSet = new Set<string>(allowed);
  const seen = new Set<T>();
  const result: T[] = [];
  for (const raw of params.getAll(key)) {
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (allowedSet.has(trimmed) && !seen.has(trimmed as T)) {
        seen.add(trimmed as T);
        result.push(trimmed as T);
      }
    }
  }
  return result;
}

function parseStringList(params: URLSearchParams, key: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of params.getAll(key)) {
    const trimmed = raw.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function resolveLibrarySection(param: string | null): LibrarySection {
  if (param && (LIBRARY_SECTIONS as readonly string[]).includes(param)) {
    return param as LibrarySection;
  }
  return 'todos';
}

export function resolveLibrarySort(param: string | null): LibrarySortKey {
  if (param && (LIBRARY_SORT_KEYS as readonly string[]).includes(param)) {
    return param as LibrarySortKey;
  }
  return 'recent_added';
}

export function resolveLibraryViewMode(param: string | null): LibraryViewMode {
  if (param && (LIBRARY_VIEW_MODES as readonly string[]).includes(param)) {
    return param as LibraryViewMode;
  }
  return 'grade';
}

const RATING_FILTER_KEYS = RATING_FILTER_OPTIONS.map((opt) => opt.key);

export function parseLibrarySearchParams(params: URLSearchParams): LibraryQueryState {
  return {
    section: resolveLibrarySection(params.get('secao')),
    query: params.get('q') ?? '',
    filters: {
      ownershipStatuses: parseEnumList(params, 'posse', OWNERSHIP_STATUSES),
      readingStatuses: parseEnumList(params, 'estado', READING_STATUSES),
      genres: parseStringList(params, 'genero'),
      formats: parseEnumList(params, 'formato', BOOK_FORMATS),
      shelfIds: parseStringList(params, 'prateleira'),
      favoritesOnly: params.get('fav') === '1',
      ratingFilters: parseEnumList(params, 'avaliacao', RATING_FILTER_KEYS),
    },
    sort: resolveLibrarySort(params.get('ordem')),
    viewMode: resolveLibraryViewMode(params.get('modo')),
  };
}

export function buildLibrarySearchParams(state: LibraryQueryState): URLSearchParams {
  const params = new URLSearchParams();

  if (state.section !== 'todos') {
    params.set('secao', state.section);
  }
  if (state.query.length > 0) {
    params.set('q', state.query);
  }
  if (state.section === 'todos' && state.filters.ownershipStatuses.length > 0) {
    params.set('posse', state.filters.ownershipStatuses.join(','));
  }
  if (state.filters.readingStatuses.length > 0) {
    params.set('estado', state.filters.readingStatuses.join(','));
  }
  for (const genre of state.filters.genres) {
    params.append('genero', genre);
  }
  if (state.filters.formats.length > 0) {
    params.set('formato', state.filters.formats.join(','));
  }
  for (const shelfId of state.filters.shelfIds) {
    params.append('prateleira', shelfId);
  }
  if (state.filters.favoritesOnly) {
    params.set('fav', '1');
  }
  if (state.filters.ratingFilters.length > 0) {
    params.set('avaliacao', state.filters.ratingFilters.join(','));
  }
  if (state.sort !== 'recent_added') {
    params.set('ordem', state.sort);
  }
  if (state.viewMode !== 'grade') {
    params.set('modo', state.viewMode);
  }

  return params;
}
