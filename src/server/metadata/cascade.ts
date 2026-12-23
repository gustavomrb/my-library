import {
  detectLanguageVariant,
  hasBrazilianIsbnPrefix,
  selectAndRankEditions,
} from '../../shared/editions.js';
import {
  isBrazilianIsbn,
  looksLikePortugueseSynopsis,
  normalizeExternalGenres,
  normalizeExternalRatingFields,
  normalizeIsbn,
  normalizeLanguageLabel,
  PORTUGUESE_LANGUAGE_LABEL,
  type BookIsbnResponse,
  type BookSearchResponse,
  type BookSynopsisResponse,
  type BookWorkEditionsResponse,
  type ExternalBookMetadata,
  type ExternalBookSeriesMetadata,
  type ExternalEdition,
  type ExternalWork,
  type ExternalWorkSearchResult,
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
  type RawExternalEdition,
  type RawExternalWorkWithEditions,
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

    const externalWorkId = item.externalWorkId?.trim() || null;
    const externalProvider = externalWorkId ? (item.externalProvider ?? provider) : null;

    knownVolumes.push({
      title,
      authors: authors.length > 0 ? authors : [...fallbackAuthors],
      volumeNumber,
      isbn: normalizeIsbn(item.isbn),
      coverUrl: sanitizeCoverUrl(item.coverUrl),
      ...ratingFields,
      externalProvider,
      externalWorkId,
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

function mergeExternalBooks(
  primary: ExternalBookMetadata,
  secondary: ExternalBookMetadata,
): ExternalBookMetadata {
  const providersUsed = Array.from(new Set([...primary.providersUsed, ...secondary.providersUsed]));
  const genres = normalizeExternalGenres([...primary.genres, ...secondary.genres]);

  const ratingFields = normalizeExternalRatingFields(
    primary.externalRating !== null ? primary : secondary,
  );

  const shouldReplaceWithPortugueseSynopsis =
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

function needsEnrichment(book: ExternalBookMetadata): boolean {
  return (
    !book.coverUrl ||
    !book.synopsis ||
    !looksLikePortugueseSynopsis(book.synopsis) ||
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

function buildEditionsWithAllLanguages(
  rawEditions: readonly RawExternalEdition[],
  work: ExternalWork,
  normalizedEditions: readonly ExternalEdition[],
  matchIsbn?: string | null,
): ExternalEdition[] {
  if (rawEditions.length === 0) {
    return [...normalizedEditions];
  }
  const allRanked = selectAndRankEditions(
    rawEditions.map((ed) => normalizeRawEdition(ed, work.title)),
    {
      lang: 'all',
      matchIsbn,
      defaultPhysicalEditionId: work.defaultPhysicalEditionId,
      defaultCoverEditionId: work.defaultCoverEditionId,
    },
  ).editions;
  const initialRecommendedId =
    normalizedEditions.find((ed) => ed.isRecommended)?.editionId ??
    normalizedEditions[0]?.editionId ??
    null;
  const effectiveIds = new Set(normalizedEditions.map((ed) => ed.editionId));
  const extraEditions = allRanked.filter((ed) => !effectiveIds.has(ed.editionId));
  return [
    ...normalizedEditions,
    ...extraEditions.map((ed) => ({
      ...ed,
      isRecommended: ed.editionId === initialRecommendedId,
    })),
  ];
}

function buildFallbackIsbnResponse(
  raw: RawExternalBook,
  isbn: string,
  lang: SearchLangFilter,
  warning?: string,
): BookIsbnResponse {
  const summary = normalizeRawBookToWorkSummary(raw);
  const editionIsbn = summary.recommendedEdition.isbn ?? isbn;
  const edition: ExternalEdition = {
    ...summary.recommendedEdition,
    isbn: editionIsbn,
    languageVariant:
      summary.recommendedEdition.language === PORTUGUESE_LANGUAGE_LABEL
        ? detectLanguageVariant({ languageCode2: raw.language, isbn: editionIsbn })
        : null,
    isRecommended: true,
    matchesIsbn: true,
  };
  const work: ExternalWork = {
    ...summary.work,
    editionsCount: 1,
  };
  const effectiveLang: SearchLangFilter =
    lang === 'pt' && edition.language !== PORTUGUESE_LANGUAGE_LABEL ? 'all' : lang;

  return {
    isbn,
    work,
    editions: [edition],
    matchedEditionId: edition.editionId,
    effectiveLang,
    providersUsed: [work.provider],
    ...(warning ? { warning } : {}),
  };
}

export async function lookupBookMetadataByIsbn(
  client: BookMetadataClient,
  rawIsbn: string,
  lang: SearchLangFilter = 'pt',
): Promise<BookIsbnResponse> {
  const isbn = normalizeIsbn(rawIsbn);
  if (!isbn) {
    throw new Error('ISBN inválido.');
  }

  const tracker = createCascadeTracker();
  const brazilianIsbn = hasBrazilianIsbnPrefix(isbn);
  let warning: string | undefined;

  // 1. Hardcover (primária; até 2 passos rasos sem sinopse nem merge com fallback)
  if (client.lookupHardcoverWorkByIsbn) {
    const hcWorkRaw = await tracker.run(
      () => client.lookupHardcoverWorkByIsbn!(isbn, lang),
      (error) => {
        warning = formatHardcoverWarning(error);
      },
    );
    if (hcWorkRaw && hcWorkRaw.title.trim()) {
      const normalized = normalizeRawWorkWithEditions(hcWorkRaw, lang, isbn);
      const editionsWithAllLanguages = buildEditionsWithAllLanguages(
        hcWorkRaw.editions,
        normalized.work,
        normalized.editions,
        isbn,
      );
      const matched =
        editionsWithAllLanguages.find((ed) => ed.matchesIsbn) ??
        editionsWithAllLanguages[0] ??
        null;
      const synthesizedWarning = normalized.synthesized
        ? 'Esta Obra ainda não possui Edições detalhadas na base; exibindo os dados gerais da Obra.'
        : undefined;
      return {
        isbn,
        work: normalized.work,
        editions: editionsWithAllLanguages,
        matchedEditionId: matched?.editionId ?? null,
        effectiveLang: normalized.effectiveLang,
        providersUsed: [normalized.work.provider],
        ...(synthesizedWarning ? { warning: synthesizedWarning } : {}),
      };
    }
  } else {
    const hcRaw = await tracker.run(
      () => client.lookupHardcoverByIsbn(isbn),
      (error) => {
        warning = formatHardcoverWarning(error);
      },
    );
    if (hcRaw && hcRaw.title.trim()) {
      return buildFallbackIsbnResponse(hcRaw, isbn, lang);
    }
  }

  // 2. Cascata sequencial de fallback: BrasilAPI (ISBN BR) -> Google Books -> Open Library.
  // Para no 1º provedor com title válido, sem merge entre provedores e sem sinopse.
  if (brazilianIsbn) {
    const brRaw = await tracker.run(() => client.lookupBrasilApiByIsbn(isbn));
    if (brRaw && brRaw.title.trim()) {
      return buildFallbackIsbnResponse(brRaw, isbn, lang, warning);
    }
  }

  const gbRaw = await tracker.run(() => client.lookupGoogleBooksByIsbn(isbn));
  if (gbRaw && gbRaw.title.trim()) {
    return buildFallbackIsbnResponse(gbRaw, isbn, lang, warning);
  }

  const olRaw = await tracker.run(() => client.lookupOpenLibraryByIsbn(isbn));
  if (olRaw && olRaw.title.trim()) {
    return buildFallbackIsbnResponse(olRaw, isbn, lang, warning);
  }

  if (tracker.allFailed()) {
    throw new MetadataProvidersUnavailableError();
  }

  return {
    isbn,
    work: null,
    editions: [],
    matchedEditionId: null,
    effectiveLang: lang,
    providersUsed: [],
    ...(warning ? { warning } : {}),
  };
}

const MAX_SEARCH_RESULTS = 10;

function sanitizeAudioSeconds(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw) || raw <= 0) return null;
  return Math.round(raw);
}

function normalizeRawEdition(
  raw: RawExternalEdition,
  fallbackTitle: string,
): ExternalEdition {
  const isbn = normalizeIsbn(raw.isbn);
  const language = normalizeLanguageLabel(raw.language);
  const languageVariant =
    raw.languageVariant ??
    detectLanguageVariant({
      languageCode2: raw.language,
      countryCode2: raw.countryCode2,
      countryCode3: raw.countryCode3,
      countryName: raw.countryName,
      isbn,
    });

  return {
    editionId: raw.editionId,
    title: raw.title.trim() || fallbackTitle,
    subtitle: raw.subtitle?.trim() || null,
    isbn,
    publisher: raw.publisher?.trim() || null,
    publishedYear: sanitizeYear(raw.publishedYear),
    totalPages: sanitizePages(raw.totalPages),
    audioSeconds: sanitizeAudioSeconds(raw.audioSeconds),
    language,
    languageVariant: language === PORTUGUESE_LANGUAGE_LABEL ? languageVariant : null,
    coverUrl: sanitizeCoverUrl(raw.coverUrl),
    readingFormat: raw.readingFormat ?? null,
    editionFormat: raw.editionFormat?.trim() || null,
    editionInformation: raw.editionInformation?.trim() || null,
    usersCount:
      typeof raw.usersCount === 'number' && Number.isFinite(raw.usersCount) && raw.usersCount >= 0
        ? Math.round(raw.usersCount)
        : null,
    score: 0,
    isRecommended: false,
    matchesIsbn: false,
  };
}

function buildSynthesizedEdition(
  work: ExternalWork,
  rawCoverUrl: string | null,
  isbn: string | null = null,
): ExternalEdition {
  return {
    editionId: `work-${work.workId}`,
    title: work.title,
    subtitle: null,
    isbn,
    publisher: null,
    publishedYear: null,
    totalPages: null,
    audioSeconds: null,
    language: null,
    languageVariant: null,
    coverUrl: sanitizeCoverUrl(rawCoverUrl),
    readingFormat: null,
    editionFormat: null,
    usersCount: null,
    score: 0,
    isRecommended: true,
    matchesIsbn: Boolean(isbn),
  };
}

function normalizeRawWorkWithEditions(
  raw: RawExternalWorkWithEditions,
  lang: SearchLangFilter,
  matchIsbn?: string | null,
): {
  work: ExternalWork;
  editions: ExternalEdition[];
  effectiveLang: SearchLangFilter;
  synthesized: boolean;
  allEditionsEmpty: boolean;
} {
  const title = raw.title.trim();
  const authors = sanitizeAuthors(raw.authors);
  const ratingFields = normalizeExternalRatingFields({
    externalRating: sanitizeRating(raw.externalRating),
    externalRatingsCount: sanitizeRatingsCount(raw.externalRatingsCount),
    externalRatingSource: raw.provider,
  });

  const work: ExternalWork = {
    provider: raw.provider,
    workId: raw.workId,
    title,
    authors,
    synopsis: sanitizeSynopsis(raw.synopsis),
    genres: normalizeExternalGenres(raw.rawCategories),
    ...ratingFields,
    editionsCount:
      typeof raw.editionsCount === 'number' &&
      Number.isInteger(raw.editionsCount) &&
      raw.editionsCount >= 0
        ? raw.editionsCount
        : raw.editions.length > 0
          ? raw.editions.length
          : null,
    defaultPhysicalEditionId: raw.defaultPhysicalEditionId ?? null,
    defaultCoverEditionId: raw.defaultCoverEditionId ?? null,
  };

  if (raw.editions.length === 0) {
    return {
      work,
      editions: [buildSynthesizedEdition(work, raw.coverUrl, matchIsbn ?? null)],
      effectiveLang: lang,
      synthesized: true,
      allEditionsEmpty: true,
    };
  }

  const normalizedEditions = raw.editions.map((ed) => normalizeRawEdition(ed, title));
  const ranked = selectAndRankEditions(normalizedEditions, {
    lang,
    matchIsbn,
    defaultPhysicalEditionId: work.defaultPhysicalEditionId,
    defaultCoverEditionId: work.defaultCoverEditionId,
  });

  return {
    work,
    editions: ranked.editions,
    effectiveLang: ranked.effectiveLang,
    synthesized: false,
    allEditionsEmpty: ranked.allEditionsEmpty,
  };
}

function normalizeRawBookToWorkSummary(
  raw: RawExternalBook,
  providersUsed: MetadataProvider[] = [raw.provider],
): ExternalWorkSearchResult {
  const book = normalizeRawExternalBook(raw, providersUsed);
  const work: ExternalWork = {
    provider: book.provider,
    workId: book.externalId,
    title: book.title,
    authors: book.authors,
    synopsis: book.synopsis,
    genres: book.genres,
    externalRating: book.externalRating,
    externalRatingsCount: book.externalRatingsCount,
    externalRatingSource: book.externalRatingSource,
    editionsCount: book.provider === 'hardcover' ? null : 1,
  };
  const recommendedEdition: ExternalEdition = {
    editionId: `${book.provider}:${book.externalId}`,
    title: book.title,
    subtitle: null,
    isbn: book.isbn,
    publisher: book.publisher,
    publishedYear: book.publishedYear,
    totalPages: book.totalPages,
    audioSeconds: null,
    language: book.language,
    languageVariant:
      book.language === PORTUGUESE_LANGUAGE_LABEL
        ? detectLanguageVariant({ languageCode2: raw.language, isbn: book.isbn })
        : null,
    coverUrl: book.coverUrl,
    readingFormat: null,
    editionFormat: null,
    usersCount: null,
    score: 0,
    isRecommended: true,
    matchesIsbn: false,
  };
  return {
    work,
    recommendedEdition,
    providersUsed,
  };
}

function matchesSearchLanguage(book: ExternalBookMetadata, lang: SearchLangFilter): boolean {
  if (lang === 'all') return true;
  return book.language === PORTUGUESE_LANGUAGE_LABEL;
}

function deduplicateWorkResults(
  items: ExternalWorkSearchResult[],
): ExternalWorkSearchResult[] {
  const seen = new Set<string>();
  const output: ExternalWorkSearchResult[] = [];
  for (const item of items) {
    if (!item.work.title) continue;
    const key =
      item.work.provider === 'hardcover'
        ? `hc:${item.work.workId}`
        : item.recommendedEdition.isbn
          ? `isbn:${item.recommendedEdition.isbn}`
          : `title:${normalizeSearchText(item.work.title)}|author:${normalizeSearchText(item.work.authors[0] ?? '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

function prepareWorkSearchResults(
  items: RawExternalBook[],
  lang: SearchLangFilter,
): ExternalWorkSearchResult[] {
  return deduplicateWorkResults(
    items
      .filter((item) => item.title.trim().length > 0)
      .map((item) => normalizeRawBookToWorkSummary(item))
      .filter((item) =>
        lang === 'all' ? true : item.recommendedEdition.language === PORTUGUESE_LANGUAGE_LABEL,
      ),
  ).slice(0, MAX_SEARCH_RESULTS);
}

function prepareHardcoverWorkResults(
  items: RawExternalWorkWithEditions[],
  lang: SearchLangFilter,
): ExternalWorkSearchResult[] {
  const prepared: ExternalWorkSearchResult[] = [];
  for (const item of items) {
    if (!item.title.trim()) continue;
    const normalized = normalizeRawWorkWithEditions(item, lang);
    const recommendedEdition = normalized.editions[0];
    if (!recommendedEdition) continue;

    if (lang === 'pt') {
      const hasPortuguese = item.editions.some(
        (ed) => normalizeLanguageLabel(ed.language) === PORTUGUESE_LANGUAGE_LABEL,
      );
      if (item.editions.length > 0 && !hasPortuguese) continue;
    }

    prepared.push({
      work: normalized.work,
      recommendedEdition,
      providersUsed: [normalized.work.provider],
    });
  }
  return deduplicateWorkResults(prepared).slice(0, MAX_SEARCH_RESULTS);
}

export async function searchBooksMetadata(
  client: BookMetadataClient,
  query: string,
  lang: SearchLangFilter,
): Promise<BookSearchResponse> {
  const trimmedQuery = query.trim();

  const tracker = createCascadeTracker();
  const providersUsed: MetadataProvider[] = [];
  let results: ExternalWorkSearchResult[] = [];
  let warning: string | undefined;

  // 1. Hardcover (primária; busca textual enxuta sem árvore de Séries)
  if (client.searchHardcoverWorks) {
    const hcWorks = await tracker.run(
      () => client.searchHardcoverWorks!(trimmedQuery, lang),
      (error) => {
        warning = formatHardcoverWarning(error);
      },
    );
    if (hcWorks) {
      const normalized = prepareHardcoverWorkResults(hcWorks, lang);
      if (normalized.length > 0) {
        results = normalized;
        providersUsed.push('hardcover');
      }
    }
  } else {
    const hcItems = await tracker.run(
      () => client.searchHardcover(trimmedQuery, lang),
      (error) => {
        warning = formatHardcoverWarning(error);
      },
    );
    if (hcItems) {
      const normalized = prepareWorkSearchResults(hcItems, lang);
      if (normalized.length > 0) {
        results = normalized;
        providersUsed.push('hardcover');
      }
    }
  }

  // 2. Google Books (fallback quando Hardcover falha, está sem token ou não retorna resultados)
  if (results.length === 0) {
    const gbItems = await tracker.run(() => client.searchGoogleBooks(trimmedQuery, lang));
    if (gbItems) {
      const normalized = prepareWorkSearchResults(gbItems, lang);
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
      const normalized = prepareWorkSearchResults(olItems, lang);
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

export async function getWorkEditions(
  client: BookMetadataClient,
  provider: MetadataProvider,
  workId: string,
  lang: SearchLangFilter,
): Promise<BookWorkEditionsResponse | null> {
  if (provider !== 'hardcover') {
    return null;
  }
  if (!client.getHardcoverWorkEditions) {
    throw new MetadataProvidersUnavailableError(
      'O carregamento de Edições sob demanda não está disponível no momento.',
    );
  }

  const raw = await client.getHardcoverWorkEditions(workId, lang);
  if (!raw) {
    return null;
  }

  const normalized = normalizeRawWorkWithEditions(raw, lang);
  // Preserva também as edições em outros idiomas para alternância instantânea no cliente
  // (Português ↔ Todos os idiomas) sem novas requisições de rede.
  const editionsWithAllLanguages = buildEditionsWithAllLanguages(
    raw.editions,
    normalized.work,
    normalized.editions,
  );

  const warning = normalized.synthesized
    ? 'Esta Obra ainda não possui Edições detalhadas na base; exibindo os dados gerais da Obra.'
    : undefined;

  return {
    work: normalized.work,
    editions: editionsWithAllLanguages,
    effectiveLang: normalized.effectiveLang,
    providersUsed: [normalized.work.provider],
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

function extractBaseTitle(title: string): string {
  const beforeDelimiter = title.split(/\s*[:]\s*|\s+[-–—]\s+/)[0] ?? title;
  return normalizeSearchText(beforeDelimiter);
}

function extractTitleNumbers(title: string): string[] {
  const matches = normalizeSearchText(title).match(/\b(?:\d+|[ivx]+)\b/g) ?? [];
  return matches.filter((token) => /^\d+$/.test(token) || /^(?:ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(token));
}

function titlesMatchForSynopsis(expectedTitle: string, candidateTitle: string): boolean {
  const expectedFull = normalizeSearchText(expectedTitle);
  const candidateFull = normalizeSearchText(candidateTitle);
  if (!expectedFull || !candidateFull) return false;
  if (expectedFull === candidateFull) return true;

  const expectedNums = extractTitleNumbers(expectedTitle).join(',');
  const candidateNums = extractTitleNumbers(candidateTitle).join(',');
  if (expectedNums !== candidateNums) return false;

  const expectedBase = extractBaseTitle(expectedTitle);
  const candidateBase = extractBaseTitle(candidateTitle);
  return Boolean(expectedBase && candidateBase && expectedBase === candidateBase);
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
