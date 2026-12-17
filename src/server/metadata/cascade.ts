import {
  isBrazilianIsbn,
  looksLikeIsbnQuery,
  normalizeExternalGenres,
  normalizeIsbn,
  normalizeLanguageLabel,
  PORTUGUESE_LANGUAGE_LABEL,
  type ExternalBookMetadata,
  type ExternalBookSeriesMetadata,
  type MetadataProvider,
  type SearchLangFilter,
} from '../../shared/metadata.js';
import type { BookCoversResponse, ExternalCoverOption } from '../../shared/covers.js';
import {
  compareSeriesVolumes,
  normalizeSeriesName,
  type DetectedKnownVolume,
} from '../../shared/series.js';
import { normalizeSearchText } from '../../shared/text.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type RawExternalBook,
  type RawHardcoverSeriesDetection,
} from './types.js';

export function formatHardcoverWarning(error: unknown): string {
  if (error instanceof HardcoverUnavailableError) {
    if (error.reason === 'missing_token') {
      return 'Hardcover não configurado no servidor (HARDCOVER_API_TOKEN ausente). Exibindo resultados das fontes alternativas.';
    }
    if (error.reason === 'rate_limited') {
      return 'Limite de consultas da Hardcover atingido temporariamente. Exibindo resultados das fontes alternativas.';
    }
  }
  return 'A Hardcover está indisponível no momento. Exibindo resultados das fontes alternativas.';
}

export class MetadataProvidersUnavailableError extends Error {
  constructor(
    message = 'Não foi possível consultar as bases externas no momento. Você pode cadastrar manualmente.',
  ) {
    super(message);
    this.name = 'MetadataProvidersUnavailableError';
  }
}

export function sanitizeSynopsis(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!cleaned) return null;
  return cleaned.length > 10000 ? cleaned.slice(0, 10000).trim() : cleaned;
}

export function sanitizeCoverUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  let normalized = trimmed;
  if (normalized.startsWith('http://')) {
    normalized = `https://${normalized.slice('http://'.length)}`;
  }

  if (!normalized.startsWith('https://')) {
    return null;
  }

  // Remove o efeito artificial de dobra de página das capas do Google Books
  try {
    const parsed = new URL(normalized);
    if (parsed.searchParams.get('edge') === 'curl') {
      parsed.searchParams.delete('edge');
    }
    return parsed.toString();
  } catch {
    return normalized;
  }
}

function sanitizeRating(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  if (raw < 0 || raw > 5) return null;
  return Math.round(raw * 100) / 100;
}

function sanitizeRatingsCount(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  const rounded = Math.round(raw);
  if (rounded < 0 || rounded > 100_000_000) return null;
  return rounded;
}

function sanitizeAuthors(rawAuthors: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawAuthors) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeSearchText(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function sanitizeYear(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isInteger(raw)) return null;
  if (raw < 1 || raw > 9999) return null;
  return raw;
}

function sanitizePages(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isInteger(raw)) return null;
  if (raw < 1 || raw > 100000) return null;
  return raw;
}

function sanitizeVolumeNumber(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  if (raw < 0 || raw > 9999.99) return null;
  return Math.round(raw * 100) / 100;
}

export function normalizeRawSeriesMetadata(
  rawSeries: RawHardcoverSeriesDetection | null | undefined,
  fallbackAuthors: readonly string[],
  provider: MetadataProvider,
): ExternalBookSeriesMetadata | null {
  const seriesName = rawSeries?.seriesName?.trim() || null;
  if (!rawSeries || !seriesName || normalizeSeriesName(seriesName).length === 0) {
    return null;
  }

  const knownVolumes: DetectedKnownVolume[] = [];
  const seenKeys = new Set<string>();

  for (const item of rawSeries.knownVolumes) {
    const title = item.title.trim();
    if (!title) continue;
    const volumeNumber = sanitizeVolumeNumber(item.volumeNumber);
    const key = `${normalizeSearchText(title)}::${volumeNumber ?? ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const authors = sanitizeAuthors(item.authors);
    const normalizedRating = sanitizeRating(item.externalRating);
    const normalizedRatingsCount =
      normalizedRating !== null ? sanitizeRatingsCount(item.externalRatingsCount) : null;

    knownVolumes.push({
      title,
      authors: authors.length > 0 ? authors : [...fallbackAuthors],
      volumeNumber,
      isbn: normalizeIsbn(item.isbn),
      coverUrl: sanitizeCoverUrl(item.coverUrl),
      externalRating: normalizedRating,
      externalRatingsCount: normalizedRatingsCount,
      externalRatingSource: normalizedRating !== null ? provider : null,
    });
  }

  knownVolumes.sort(compareSeriesVolumes);

  return {
    seriesName,
    volumeNumber: sanitizeVolumeNumber(rawSeries.volumeNumber),
    knownVolumes: knownVolumes.slice(0, 50),
  };
}

export function normalizeRawExternalBook(
  raw: RawExternalBook,
  providersUsed: MetadataProvider[] = [raw.provider],
): ExternalBookMetadata {
  const normalizedRating = sanitizeRating(raw.externalRating);
  const normalizedRatingsCount =
    normalizedRating !== null ? sanitizeRatingsCount(raw.externalRatingsCount) : null;
  const normalizedRatingSource = normalizedRating !== null ? raw.provider : null;
  const authors = sanitizeAuthors(raw.authors);

  return {
    provider: raw.provider,
    providersUsed,
    externalId: raw.externalId,
    title: raw.title.trim(),
    authors,
    isbn: normalizeIsbn(raw.isbn),
    language: normalizeLanguageLabel(raw.language),
    publisher: raw.publisher?.trim() || null,
    publishedYear: sanitizeYear(raw.publishedYear),
    totalPages: sanitizePages(raw.totalPages),
    synopsis: sanitizeSynopsis(raw.synopsis),
    genres: normalizeExternalGenres(raw.rawCategories),
    coverUrl: sanitizeCoverUrl(raw.coverUrl),
    externalRating: normalizedRating,
    externalRatingsCount: normalizedRatingsCount,
    externalRatingSource: normalizedRatingSource,
    series: normalizeRawSeriesMetadata(raw.series, authors, raw.provider),
  };
}

function mergeExternalBooks(
  primary: ExternalBookMetadata,
  secondary: ExternalBookMetadata,
): ExternalBookMetadata {
  const providersUsed = Array.from(new Set([...primary.providersUsed, ...secondary.providersUsed]));
  const genres = normalizeExternalGenres([...primary.genres, ...secondary.genres]);

  const usePrimaryRating = primary.externalRating !== null;
  const externalRating = usePrimaryRating ? primary.externalRating : secondary.externalRating;
  const externalRatingsCount = usePrimaryRating
    ? primary.externalRatingsCount
    : secondary.externalRatingsCount;
  const externalRatingSource = usePrimaryRating
    ? primary.externalRatingSource
    : secondary.externalRatingSource;

  return {
    provider: primary.provider,
    providersUsed,
    externalId: primary.externalId,
    title: primary.title || secondary.title,
    authors: primary.authors.length > 0 ? primary.authors : secondary.authors,
    isbn: primary.isbn ?? secondary.isbn,
    language: primary.language ?? secondary.language,
    publisher: primary.publisher ?? secondary.publisher,
    publishedYear: primary.publishedYear ?? secondary.publishedYear,
    totalPages: primary.totalPages ?? secondary.totalPages,
    synopsis: primary.synopsis ?? secondary.synopsis,
    genres,
    coverUrl: primary.coverUrl ?? secondary.coverUrl,
    externalRating,
    externalRatingsCount,
    externalRatingSource,
    series: primary.series ?? secondary.series ?? null,
  };
}

function needsEnrichment(book: ExternalBookMetadata): boolean {
  return (
    !book.coverUrl ||
    !book.synopsis ||
    book.totalPages === null ||
    !book.publisher ||
    book.publishedYear === null ||
    book.genres.length === 0 ||
    book.externalRating === null ||
    book.authors.length === 0
  );
}

function deduplicateResults(items: ExternalBookMetadata[]): ExternalBookMetadata[] {
  const seen = new Set<string>();
  const output: ExternalBookMetadata[] = [];

  for (const item of items) {
    if (!item.title) continue;
    const key = item.isbn
      ? `isbn:${item.isbn}`
      : `title:${normalizeSearchText(item.title)}|author:${normalizeSearchText(item.authors[0] ?? '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }

  return output;
}

function createCascadeTracker() {
  let attempted = 0;
  let failed = 0;

  return {
    async run<T>(fn: () => Promise<T>, onError?: (error: unknown) => void): Promise<T | null> {
      attempted += 1;
      try {
        return await fn();
      } catch (error) {
        failed += 1;
        onError?.(error);
        return null;
      }
    },
    allFailed(): boolean {
      return attempted > 0 && failed === attempted;
    },
  };
}

export async function lookupBookMetadataByIsbn(
  client: BookMetadataClient,
  rawIsbn: string,
): Promise<{
  isbn: string;
  result: ExternalBookMetadata | null;
  providersUsed: MetadataProvider[];
  warning?: string;
}> {
  const isbn = normalizeIsbn(rawIsbn);
  if (!isbn) {
    throw new Error('ISBN inválido.');
  }

  const tracker = createCascadeTracker();
  let merged: ExternalBookMetadata | null = null;
  let warning: string | undefined;

  // 1. Hardcover (primária)
  const hcRaw = await tracker.run(
    () => client.lookupHardcoverByIsbn(isbn),
    (error) => {
      warning = formatHardcoverWarning(error);
    },
  );
  if (hcRaw && hcRaw.title.trim()) {
    merged = normalizeRawExternalBook(hcRaw);
  }

  // 2. BrasilAPI (?providers=cbl) — acionada apenas para ISBNs brasileiros 97885 / 97865
  if (isBrazilianIsbn(isbn) && (!merged || needsEnrichment(merged))) {
    const brRaw = await tracker.run(() => client.lookupBrasilApiByIsbn(isbn));
    if (brRaw && brRaw.title.trim()) {
      const normalizedBr = normalizeRawExternalBook(brRaw);
      merged = merged ? mergeExternalBooks(merged, normalizedBr) : normalizedBr;
    }
  }

  // 3. Google Books (complementação de campos faltantes e fallback)
  if (!merged || needsEnrichment(merged)) {
    const gbRaw = await tracker.run(() => client.lookupGoogleBooksByIsbn(isbn));
    if (gbRaw && gbRaw.title.trim()) {
      const normalizedGb = normalizeRawExternalBook(gbRaw);
      merged = merged ? mergeExternalBooks(merged, normalizedGb) : normalizedGb;
    }
  }

  // 4. Open Library (fallback final de metadados, capas e média externa)
  if (!merged || needsEnrichment(merged)) {
    const olRaw = await tracker.run(() => client.lookupOpenLibraryByIsbn(isbn));
    if (olRaw && olRaw.title.trim()) {
      const normalizedOl = normalizeRawExternalBook(olRaw);
      merged = merged ? mergeExternalBooks(merged, normalizedOl) : normalizedOl;
    }
  }

  if (!merged && tracker.allFailed()) {
    throw new MetadataProvidersUnavailableError();
  }

  if (merged && !merged.isbn) {
    merged = { ...merged, isbn };
  }

  return {
    isbn,
    result: merged,
    providersUsed: merged ? merged.providersUsed : [],
    ...(warning ? { warning } : {}),
  };
}

const MAX_SEARCH_RESULTS = 10;

function matchesSearchLanguage(book: ExternalBookMetadata, lang: SearchLangFilter): boolean {
  if (lang === 'all') return true;
  return book.language === PORTUGUESE_LANGUAGE_LABEL;
}

function prepareSearchResults(
  items: RawExternalBook[],
  lang: SearchLangFilter,
): ExternalBookMetadata[] {
  return deduplicateResults(
    items
      .filter((item) => item.title.trim().length > 0)
      .map((item) => normalizeRawExternalBook(item))
      .filter((item) => matchesSearchLanguage(item, lang)),
  ).slice(0, MAX_SEARCH_RESULTS);
}

export async function searchBooksMetadata(
  client: BookMetadataClient,
  query: string,
  lang: SearchLangFilter,
): Promise<{
  query: string;
  lang: SearchLangFilter;
  results: ExternalBookMetadata[];
  providersUsed: MetadataProvider[];
  warning?: string;
}> {
  const trimmedQuery = query.trim();

  if (looksLikeIsbnQuery(trimmedQuery)) {
    const lookup = await lookupBookMetadataByIsbn(client, trimmedQuery);
    return {
      query: trimmedQuery,
      lang,
      results: lookup.result ? [lookup.result] : [],
      providersUsed: lookup.providersUsed,
      ...(lookup.warning ? { warning: lookup.warning } : {}),
    };
  }

  const tracker = createCascadeTracker();
  const providersUsed: MetadataProvider[] = [];
  let results: ExternalBookMetadata[] = [];
  let warning: string | undefined;

  // 1. Hardcover (primária; sem chamadas extras por item ao Google Books)
  const hcItems = await tracker.run(
    () => client.searchHardcover(trimmedQuery, lang),
    (error) => {
      warning = formatHardcoverWarning(error);
    },
  );
  if (hcItems) {
    const normalized = prepareSearchResults(hcItems, lang);
    if (normalized.length > 0) {
      results = normalized;
      providersUsed.push('hardcover');
    }
  }

  // 2. Google Books (fallback quando Hardcover falha, está sem token ou não retorna resultados)
  if (results.length === 0) {
    const gbItems = await tracker.run(() => client.searchGoogleBooks(trimmedQuery, lang));
    if (gbItems) {
      const normalized = prepareSearchResults(gbItems, lang);
      if (normalized.length > 0) {
        results = normalized;
        providersUsed.push('google_books');
      }
    }
  }

  // 3. Open Library (fallback quando Google Books também falha ou não retorna resultados)
  if (results.length === 0) {
    const olItems = await tracker.run(() => client.searchOpenLibrary(trimmedQuery, lang));
    if (olItems) {
      const normalized = prepareSearchResults(olItems, lang);
      if (normalized.length > 0) {
        results = normalized;
        providersUsed.push('open_library');
      }
    }
  }

  if (results.length === 0 && tracker.allFailed()) {
    throw new MetadataProvidersUnavailableError();
  }

  return {
    query: trimmedQuery,
    lang,
    results,
    providersUsed,
    ...(warning ? { warning } : {}),
  };
}

export async function searchBookCovers(
  client: BookMetadataClient,
  query: string,
): Promise<BookCoversResponse> {
  const trimmedQuery = query.trim();
  const tracker = createCascadeTracker();
  let warning: string | undefined;

  const [hcItems, gbItems, olItems] = await Promise.all([
    tracker.run(
      () => client.searchHardcoverCovers(trimmedQuery),
      (error) => {
        warning = formatHardcoverWarning(error);
      },
    ),
    tracker.run(() => client.searchGoogleBooks(trimmedQuery, 'all')),
    tracker.run(() => client.searchOpenLibrary(trimmedQuery, 'all')),
  ]);

  if (hcItems === null && gbItems === null && olItems === null && tracker.allFailed()) {
    throw new MetadataProvidersUnavailableError(
      'Não foi possível buscar capas externas no momento.',
    );
  }

  const providersUsed: MetadataProvider[] = [];
  const rawCombined: RawExternalBook[] = [];

  if (hcItems && hcItems.length > 0) {
    rawCombined.push(...hcItems);
  }
  if (gbItems && gbItems.length > 0) {
    rawCombined.push(...gbItems);
  }
  if (olItems && olItems.length > 0) {
    rawCombined.push(...olItems);
  }

  const seenUrls = new Set<string>();
  const results: ExternalCoverOption[] = [];

  for (const raw of rawCombined) {
    const normalized = normalizeRawExternalBook(raw);
    if (!normalized.coverUrl) continue;
    const dedupeKey = normalized.coverUrl.toLowerCase();
    if (seenUrls.has(dedupeKey)) continue;
    seenUrls.add(dedupeKey);

    if (!providersUsed.includes(normalized.provider)) {
      providersUsed.push(normalized.provider);
    }

    results.push({
      id: `${normalized.provider}:${normalized.externalId}`,
      provider: normalized.provider,
      title: normalized.title || trimmedQuery,
      authors: normalized.authors,
      coverUrl: normalized.coverUrl,
      publishedYear: normalized.publishedYear,
      language: normalized.language,
    });
  }

  return {
    query: trimmedQuery,
    results,
    providersUsed,
    ...(warning ? { warning } : {}),
  };
}
