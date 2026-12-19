import {
  isBrazilianIsbn,
  looksLikeIsbnQuery,
  normalizeExternalGenres,
  normalizeExternalRatingFields,
  normalizeIsbn,
  normalizeLanguageLabel,
  PORTUGUESE_LANGUAGE_LABEL,
  type BookSynopsisResponse,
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
  type HardcoverUnavailableReason,
  type RawExternalBook,
  type RawHardcoverSeriesDetection,
} from './types.js';

const HARDCOVER_WARNING_MESSAGES: Record<
  'metadata' | 'series',
  Record<HardcoverUnavailableReason, string>
> = {
  metadata: {
    missing_token:
      'Hardcover não configurado no servidor (HARDCOVER_API_TOKEN ausente). Exibindo resultados das fontes alternativas.',
    rate_limited:
      'Limite de consultas da Hardcover atingido temporariamente. Exibindo resultados das fontes alternativas.',
    request_failed:
      'A Hardcover está indisponível no momento. Exibindo resultados das fontes alternativas.',
  },
  series: {
    missing_token:
      'Hardcover não configurado no servidor (HARDCOVER_API_TOKEN ausente). Não foi possível consultar Séries automaticamente.',
    rate_limited:
      'Limite de consultas da Hardcover atingido temporariamente. Tente novamente em instantes.',
    request_failed:
      'A Hardcover está indisponível no momento. Não foi possível consultar Séries automaticamente.',
  },
};

export function formatHardcoverWarning(
  error: unknown,
  context: 'metadata' | 'series' = 'metadata',
): string {
  const reason: HardcoverUnavailableReason =
    error instanceof HardcoverUnavailableError ? error.reason : 'request_failed';
  return HARDCOVER_WARNING_MESSAGES[context][reason];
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
    const ratingFields = normalizeExternalRatingFields({
      externalRating: sanitizeRating(item.externalRating),
      externalRatingsCount: sanitizeRatingsCount(item.externalRatingsCount),
      externalRatingSource: provider,
    });

    knownVolumes.push({
      title,
      authors: authors.length > 0 ? authors : [...fallbackAuthors],
      volumeNumber,
      isbn: normalizeIsbn(item.isbn),
      coverUrl: sanitizeCoverUrl(item.coverUrl),
      ...ratingFields,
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
  const ratingFields = normalizeExternalRatingFields({
    externalRating: sanitizeRating(raw.externalRating),
    externalRatingsCount: sanitizeRatingsCount(raw.externalRatingsCount),
    externalRatingSource: raw.provider,
  });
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
    ...ratingFields,
    series: normalizeRawSeriesMetadata(raw.series, authors, raw.provider),
  };
}

const PT_SYNOPSIS_STOPWORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'que',
  'com',
  'para',
  'uma',
  'um',
  'por',
  'mais',
  'como',
  'mas',
  'nao',
  'seu',
  'sua',
  'seus',
  'suas',
  'entre',
  'sobre',
  'pelo',
  'pela',
  'historia',
  'livro',
  'vida',
  'mundo',
  'quando',
  'onde',
  'quem',
  'tambem',
  'apos',
  'ate',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'ao',
  'aos',
  'foi',
  'sao',
  'esta',
  'este',
  'essa',
  'esse',
  'num',
  'numa',
  'ser',
  'tem',
  'muito',
  'ainda',
  'depois',
  'antes',
  'sem',
]);

const EN_SYNOPSIS_STOPWORDS = new Set([
  'the',
  'and',
  'of',
  'to',
  'in',
  'is',
  'that',
  'for',
  'with',
  'from',
  'this',
  'his',
  'her',
  'their',
  'which',
  'who',
  'into',
  'about',
  'when',
  'where',
  'what',
  'they',
  'them',
  'have',
  'has',
  'was',
  'were',
  'will',
  'would',
  'book',
  'story',
  'world',
  'life',
  'not',
  'but',
  'are',
  'been',
  'an',
  'by',
  'on',
  'at',
  'as',
  'it',
  'its',
  'he',
  'she',
  'you',
  'your',
  'our',
  'out',
  'one',
  'all',
]);

function looksLikePortugueseSynopsis(synopsis: string | null): boolean {
  if (!synopsis) return false;
  const words = normalizeSearchText(synopsis)
    .split(/[^a-z]+/)
    .filter(Boolean);
  let ptHits = 0;
  let enHits = 0;
  for (const word of words) {
    if (PT_SYNOPSIS_STOPWORDS.has(word)) ptHits += 1;
    if (EN_SYNOPSIS_STOPWORDS.has(word)) enHits += 1;
  }
  if (ptHits > enHits) return true;
  if (enHits > ptHits) return false;
  return /[ãõçêôáéíóúà]/i.test(synopsis);
}

function mergeExternalBooks(
  primary: ExternalBookMetadata,
  secondary: ExternalBookMetadata,
  preferPortugueseSynopsis = false,
): ExternalBookMetadata {
  const providersUsed = Array.from(new Set([...primary.providersUsed, ...secondary.providersUsed]));
  const genres = normalizeExternalGenres([...primary.genres, ...secondary.genres]);

  const ratingFields = normalizeExternalRatingFields(
    primary.externalRating !== null ? primary : secondary,
  );

  const shouldReplaceWithPortugueseSynopsis =
    preferPortugueseSynopsis &&
    secondary.synopsis !== null &&
    !looksLikePortugueseSynopsis(primary.synopsis) &&
    (secondary.provider === 'brasilapi' || looksLikePortugueseSynopsis(secondary.synopsis));
  const synopsis = shouldReplaceWithPortugueseSynopsis
    ? secondary.synopsis
    : (primary.synopsis ?? secondary.synopsis);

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
    synopsis,
    genres,
    coverUrl: primary.coverUrl ?? secondary.coverUrl,
    ...ratingFields,
    series: primary.series ?? secondary.series ?? null,
  };
}

function needsEnrichment(
  book: ExternalBookMetadata,
  preferPortugueseSynopsis = false,
): boolean {
  return (
    !book.coverUrl ||
    !book.synopsis ||
    (preferPortugueseSynopsis && !looksLikePortugueseSynopsis(book.synopsis)) ||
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
  const brazilianIsbn = isBrazilianIsbn(isbn);
  const preferPortugueseSynopsis = true;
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
  if (brazilianIsbn && (!merged || needsEnrichment(merged, preferPortugueseSynopsis))) {
    const brRaw = await tracker.run(() => client.lookupBrasilApiByIsbn(isbn));
    if (brRaw && brRaw.title.trim()) {
      const normalizedBr = normalizeRawExternalBook(brRaw);
      merged = merged
        ? mergeExternalBooks(merged, normalizedBr, preferPortugueseSynopsis)
        : normalizedBr;
    }
  }

  // 3. Google Books (complementação de campos faltantes e fallback)
  if (!merged || needsEnrichment(merged, preferPortugueseSynopsis)) {
    const gbRaw = await tracker.run(() => client.lookupGoogleBooksByIsbn(isbn));
    if (gbRaw && gbRaw.title.trim()) {
      const normalizedGb = normalizeRawExternalBook(gbRaw);
      merged = merged
        ? mergeExternalBooks(merged, normalizedGb, preferPortugueseSynopsis)
        : normalizedGb;
    }
  }

  // 4. Open Library (fallback final de metadados, capas e média externa)
  if (!merged || needsEnrichment(merged, preferPortugueseSynopsis)) {
    const olRaw = await tracker.run(() => client.lookupOpenLibraryByIsbn(isbn));
    if (olRaw && olRaw.title.trim()) {
      const normalizedOl = normalizeRawExternalBook(olRaw);
      merged = merged
        ? mergeExternalBooks(merged, normalizedOl, preferPortugueseSynopsis)
        : normalizedOl;
    }
  }

  // 5. Fallback de sinopse em português via busca por título + autor no Google Books (langRestrict=pt)
  if (merged && !looksLikePortugueseSynopsis(merged.synopsis)) {
    const ptSynopsis = await findPortugueseSynopsisByTitleAuthor(
      client,
      tracker,
      merged.title,
      merged.authors,
    );
    if (ptSynopsis) {
      merged = {
        ...merged,
        synopsis: ptSynopsis,
        providersUsed: merged.providersUsed.includes('google_books')
          ? merged.providersUsed
          : [...merged.providersUsed, 'google_books'],
      };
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

function normalizeBaseTitle(title: string): string {
  const beforeColon = title.split(/[:\-–—]/)[0] ?? title;
  return normalizeSearchText(beforeColon);
}

function titlesMatchForSynopsis(expectedTitle: string, candidateTitle: string): boolean {
  const expectedFull = normalizeSearchText(expectedTitle);
  const candidateFull = normalizeSearchText(candidateTitle);
  if (!expectedFull || !candidateFull) return false;
  if (expectedFull === candidateFull) return true;

  const expectedBase = normalizeBaseTitle(expectedTitle);
  const candidateBase = normalizeBaseTitle(candidateTitle);
  if (expectedBase && candidateBase && expectedBase === candidateBase) {
    return true;
  }

  return (
    candidateFull.startsWith(`${expectedFull} `) ||
    expectedFull.startsWith(`${candidateFull} `)
  );
}

function authorsMatchForSynopsis(
  expectedAuthors: readonly string[],
  candidateAuthors: readonly string[],
): boolean {
  const normalizedExpected = expectedAuthors
    .map((author) => normalizeSearchText(author))
    .filter(Boolean);
  if (normalizedExpected.length === 0) return true;

  const normalizedCandidate = candidateAuthors
    .map((author) => normalizeSearchText(author))
    .filter(Boolean);
  if (normalizedCandidate.length === 0) return false;

  return normalizedCandidate.some((candidate) =>
    normalizedExpected.some(
      (expected) =>
        expected === candidate ||
        expected.includes(candidate) ||
        candidate.includes(expected),
    ),
  );
}

async function findPortugueseSynopsisByTitleAuthor(
  client: BookMetadataClient,
  tracker: ReturnType<typeof createCascadeTracker>,
  title: string,
  authors: readonly string[],
): Promise<string | null> {
  const trimmedTitle = title.trim();
  if (!trimmedTitle) return null;

  const cleanedAuthors = authors.map((author) => author.trim()).filter(Boolean);
  const query = cleanedAuthors[0] ? `${trimmedTitle} ${cleanedAuthors[0]}` : trimmedTitle;
  const gbItems = await tracker.run(() => client.searchGoogleBooks(query, 'pt'));
  if (!gbItems) return null;

  for (const item of gbItems) {
    if (!titlesMatchForSynopsis(trimmedTitle, item.title)) continue;
    if (!authorsMatchForSynopsis(cleanedAuthors, item.authors)) continue;
    const candidateSynopsis = sanitizeSynopsis(item.synopsis);
    if (candidateSynopsis && looksLikePortugueseSynopsis(candidateSynopsis)) {
      return candidateSynopsis;
    }
  }

  return null;
}

export async function resolvePortugueseSynopsis(
  client: BookMetadataClient,
  input: {
    title: string;
    authors?: readonly string[];
    isbn?: string | null;
    synopsis?: string | null;
  },
): Promise<BookSynopsisResponse> {
  const originalSynopsis = sanitizeSynopsis(input.synopsis);
  if (looksLikePortugueseSynopsis(originalSynopsis)) {
    return {
      synopsis: originalSynopsis,
      provider: null,
    };
  }

  const normalizedIsbn = normalizeIsbn(input.isbn);
  const tracker = createCascadeTracker();

  if (normalizedIsbn && isBrazilianIsbn(normalizedIsbn)) {
    const brRaw = await tracker.run(() => client.lookupBrasilApiByIsbn(normalizedIsbn));
    const brSynopsis = sanitizeSynopsis(brRaw?.synopsis);
    if (brSynopsis) {
      return {
        synopsis: brSynopsis,
        provider: 'brasilapi',
      };
    }
  }

  if (normalizedIsbn) {
    const gbRaw = await tracker.run(() => client.lookupGoogleBooksByIsbn(normalizedIsbn));
    const gbSynopsis = sanitizeSynopsis(gbRaw?.synopsis);
    if (gbSynopsis && looksLikePortugueseSynopsis(gbSynopsis)) {
      return {
        synopsis: gbSynopsis,
        provider: 'google_books',
      };
    }
  }

  const ptSynopsis = await findPortugueseSynopsisByTitleAuthor(
    client,
    tracker,
    input.title,
    input.authors ?? [],
  );
  if (ptSynopsis) {
    return {
      synopsis: ptSynopsis,
      provider: 'google_books',
    };
  }

  return {
    synopsis: originalSynopsis,
    provider: null,
  };
}
