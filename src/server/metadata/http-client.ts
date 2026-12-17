import {
  normalizeIsbn,
  PORTUGUESE_LANGUAGE_LABEL,
  type SearchLangFilter,
} from '../../shared/metadata.js';
import { normalizeSearchText } from '../../shared/text.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type RawExternalBook,
  type RawHardcoverSeriesDetection,
  type RawHardcoverSeriesKnownVolume,
  type SeriesDetectionQuery,
} from './types.js';

const HARDCOVER_GRAPHQL_URL = 'https://api.hardcover.app/v1/graphql';

const HARDCOVER_SEARCH_QUERY = `
  query HardcoverSearchBooks($query: String!, $perPage: Int!) {
    search(query: $query, query_type: "Book", per_page: $perPage, page: 1) {
      ids
    }
  }
`;

const HARDCOVER_BOOK_SERIES_SELECTION = `
      book_series {
        position
        series {
          id
          name
          book_series {
            position
            book {
              id
              title
              rating
              ratings_count
              cached_image
              cached_contributors
              default_physical_edition_id
              default_cover_edition_id
              editions {
                id
                title
                isbn_13
                isbn_10
                pages
                release_date
                cached_image
                publisher {
                  name
                }
                language {
                  code2
                  code3
                  language
                }
              }
            }
          }
        }
      }
`;

const HARDCOVER_COVERS_BY_IDS_QUERY = `
  query HardcoverCoversByIds($ids: [Int!]!) {
    books(where: { id: { _in: $ids } }) {
      id
      title
      description
      release_date
      pages
      rating
      ratings_count
      cached_image
      cached_contributors
      cached_tags
      default_physical_edition_id
      default_cover_edition_id
      editions {
        id
        title
        isbn_13
        isbn_10
        pages
        release_date
        cached_image
        publisher {
          name
        }
        language {
          code2
          code3
          language
        }
      }
    }
  }
`;

const HARDCOVER_BOOKS_BY_IDS_QUERY = `
  query HardcoverBooksByIds($ids: [Int!]!) {
    books(where: { id: { _in: $ids } }) {
      id
      title
      description
      release_date
      pages
      rating
      ratings_count
      cached_image
      cached_contributors
      cached_tags
      default_physical_edition_id
      default_cover_edition_id
      editions {
        id
        title
        isbn_13
        isbn_10
        pages
        release_date
        cached_image
        publisher {
          name
        }
        language {
          code2
          code3
          language
        }
      }
      ${HARDCOVER_BOOK_SERIES_SELECTION}
    }
  }
`;

const HARDCOVER_EDITION_BY_ISBN_QUERY = `
  query HardcoverEditionByIsbn($isbn: String!) {
    editions(
      where: { _or: [{ isbn_13: { _eq: $isbn } }, { isbn_10: { _eq: $isbn } }] }
      limit: 5
    ) {
      id
      title
      isbn_13
      isbn_10
      pages
      release_date
      cached_image
      publisher {
        name
      }
      language {
        code2
        code3
        language
      }
      book {
        id
        title
        description
        release_date
        pages
        rating
        ratings_count
        cached_image
        cached_contributors
        cached_tags
        ${HARDCOVER_BOOK_SERIES_SELECTION}
      }
    }
  }
`;

const HARDCOVER_SERIES_BY_BOOK_IDS_QUERY = `
  query HardcoverSeriesByBookIds($ids: [Int!]!) {
    books(where: { id: { _in: $ids } }) {
      id
      title
      cached_contributors
      ${HARDCOVER_BOOK_SERIES_SELECTION}
    }
  }
`;

interface HardcoverLanguage {
  code2?: string | null;
  code3?: string | null;
  language?: string | null;
}

interface HardcoverEdition {
  id?: number | string | null;
  title?: string | null;
  isbn_13?: string | null;
  isbn_10?: string | null;
  pages?: number | null;
  release_date?: string | null;
  cached_image?: unknown;
  publisher?: { name?: string | null } | null;
  language?: HardcoverLanguage | null;
}

interface HardcoverBook {
  id?: number | string | null;
  title?: string | null;
  description?: string | null;
  release_date?: string | null;
  pages?: number | null;
  rating?: number | null;
  ratings_count?: number | null;
  cached_image?: unknown;
  cached_contributors?: unknown;
  cached_tags?: unknown;
  default_physical_edition_id?: number | null;
  default_cover_edition_id?: number | null;
  editions?: HardcoverEdition[] | null;
}

interface HardcoverEditionWithBook extends HardcoverEdition {
  book?: HardcoverBookWithSeries | null;
}

interface HardcoverSeriesVolumeEntry {
  position?: number | string | null;
  book?: HardcoverBook | null;
}

interface HardcoverBookSeriesEntry {
  position?: number | string | null;
  series?: {
    id?: number | string | null;
    name?: string | null;
    book_series?: HardcoverSeriesVolumeEntry[] | null;
  } | null;
}

interface HardcoverBookWithSeries extends HardcoverBook {
  book_series?: HardcoverBookSeriesEntry[] | null;
}

interface HardcoverGraphqlResponse<T> {
  data?: T;
  errors?: Array<{ message?: string }>;
}

function normalizeHardcoverAuthorization(token: string | undefined): string | undefined {
  const trimmed = token?.trim();
  if (!trimmed) return undefined;
  const rawToken = trimmed.replace(/^bearer\s+/i, '').trim();
  return rawToken ? `Bearer ${rawToken}` : undefined;
}

function extractHardcoverImageUrl(cachedImage: unknown): string | null {
  if (!cachedImage) return null;
  if (typeof cachedImage === 'string') {
    const trimmed = cachedImage.trim();
    return trimmed || null;
  }
  if (typeof cachedImage === 'object' && cachedImage !== null && 'url' in cachedImage) {
    const url = (cachedImage as { url?: unknown }).url;
    if (typeof url === 'string' && url.trim()) {
      return url.trim();
    }
  }
  return null;
}

function extractHardcoverAuthors(cachedContributors: unknown): string[] {
  if (!Array.isArray(cachedContributors)) return [];
  const names: string[] = [];
  for (const entry of cachedContributors) {
    if (typeof entry === 'string' && entry.trim()) {
      names.push(entry.trim());
      continue;
    }
    if (typeof entry === 'object' && entry !== null) {
      const record = entry as { author?: { name?: unknown }; name?: unknown };
      if (typeof record.author?.name === 'string' && record.author.name.trim()) {
        names.push(record.author.name.trim());
      } else if (typeof record.name === 'string' && record.name.trim()) {
        names.push(record.name.trim());
      }
    }
  }
  return names;
}

function extractHardcoverTags(cachedTags: unknown): string[] {
  if (!cachedTags) return [];
  const tags: string[] = [];
  const collect = (items: unknown) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (typeof item === 'string' && item.trim()) {
        tags.push(item.trim());
      } else if (typeof item === 'object' && item !== null) {
        const record = item as { tag?: unknown; name?: unknown };
        if (typeof record.tag === 'string' && record.tag.trim()) {
          tags.push(record.tag.trim());
        } else if (typeof record.name === 'string' && record.name.trim()) {
          tags.push(record.name.trim());
        }
      }
    }
  };

  if (Array.isArray(cachedTags)) {
    collect(cachedTags);
    return tags;
  }

  if (typeof cachedTags === 'object' && cachedTags !== null) {
    const record = cachedTags as Record<string, unknown>;
    if ('Genre' in record) collect(record.Genre);
    if ('genre' in record) collect(record.genre);
    if (tags.length === 0) {
      for (const value of Object.values(record)) {
        collect(value);
      }
    }
  }

  return tags;
}

function isPortugueseHardcoverEdition(edition: HardcoverEdition): boolean {
  const code2 = edition.language?.code2?.trim().toLowerCase();
  if (code2 === 'pt') return true;
  const code3 = edition.language?.code3?.trim().toLowerCase();
  if (code3 === 'por') return true;
  const label = normalizeSearchText(edition.language?.language ?? '');
  return label.startsWith('portug');
}

function scoreHardcoverEdition(edition: HardcoverEdition, book?: HardcoverBook): number {
  let score = 0;
  if (extractHardcoverImageUrl(edition.cached_image)) score += 4;
  if (normalizeIsbn(edition.isbn_13 ?? edition.isbn_10)) score += 3;
  if (edition.publisher?.name?.trim()) score += 2;
  if (typeof edition.pages === 'number' && edition.pages > 0) score += 1;
  if (edition.release_date?.trim()) score += 1;
  if (
    book &&
    edition.id !== null &&
    edition.id !== undefined &&
    (Number(edition.id) === book.default_physical_edition_id ||
      Number(edition.id) === book.default_cover_edition_id)
  ) {
    score += 2;
  }
  return score;
}

function pickBestHardcoverEdition(
  editions: readonly HardcoverEdition[],
  book?: HardcoverBook,
): HardcoverEdition | null {
  if (editions.length === 0) return null;
  let best = editions[0]!;
  let bestScore = scoreHardcoverEdition(best, book);
  for (let i = 1; i < editions.length; i += 1) {
    const candidate = editions[i]!;
    const score = scoreHardcoverEdition(candidate, book);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function selectHardcoverEditionForLang(
  book: HardcoverBook,
  lang: SearchLangFilter,
): HardcoverEdition | null {
  const editions = book.editions ?? [];
  if (editions.length === 0) return null;

  if (lang === 'pt') {
    const ptEditions = editions.filter(isPortugueseHardcoverEdition);
    if (ptEditions.length > 0) {
      return pickBestHardcoverEdition(ptEditions, book);
    }
  }

  return pickBestHardcoverEdition(editions, book);
}

function mapHardcoverBook(
  book: HardcoverBook,
  edition: HardcoverEdition | null,
  fallbackIsbn?: string,
  externalIdOverride?: string,
  series?: RawHardcoverSeriesDetection | null,
): RawExternalBook | null {
  const title = edition?.title?.trim() || book.title?.trim() || '';
  if (!title) return null;

  const editionLang =
    edition?.language?.code2?.trim() ||
    edition?.language?.code3?.trim() ||
    edition?.language?.language?.trim() ||
    null;

  const totalPages =
    typeof edition?.pages === 'number' && edition.pages > 0
      ? edition.pages
      : typeof book.pages === 'number' && book.pages > 0
        ? book.pages
        : null;

  return {
    provider: 'hardcover',
    externalId:
      externalIdOverride ??
      (book.id !== null && book.id !== undefined
        ? String(book.id)
        : edition?.id !== null && edition?.id !== undefined
          ? `edition-${edition.id}`
          : `hc-${title}`),
    title,
    authors: extractHardcoverAuthors(book.cached_contributors),
    isbn: normalizeIsbn(edition?.isbn_13 ?? edition?.isbn_10 ?? fallbackIsbn ?? null),
    language: editionLang,
    publisher: edition?.publisher?.name?.trim() || null,
    publishedYear: extractYear(edition?.release_date ?? book.release_date ?? undefined),
    totalPages,
    synopsis: book.description ?? null,
    rawCategories: extractHardcoverTags(book.cached_tags),
    coverUrl:
      extractHardcoverImageUrl(edition?.cached_image) ??
      extractHardcoverImageUrl(book.cached_image),
    externalRating: typeof book.rating === 'number' ? book.rating : null,
    externalRatingsCount: typeof book.ratings_count === 'number' ? book.ratings_count : null,
    ...(series !== undefined ? { series } : {}),
  };
}

function isPortugueseQueryLanguage(language: string | null): boolean {
  if (!language) return false;
  const norm = normalizeSearchText(language);
  return norm === 'pt' || norm.startsWith('pt-') || norm === 'por' || norm.startsWith('portugues');
}

function parseHardcoverSeriesPosition(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(num) || num < 0 || num > 9999.99) return null;
  return Math.round(num * 100) / 100;
}

function authorsOverlapHardcover(
  expectedAuthors: readonly string[],
  candidateAuthors: readonly string[],
): boolean {
  if (expectedAuthors.length === 0 || candidateAuthors.length === 0) return true;
  const expectedNorm = expectedAuthors.map((author) => normalizeSearchText(author)).filter(Boolean);
  if (expectedNorm.length === 0) return true;
  return candidateAuthors.some((candidate) => {
    const normCandidate = normalizeSearchText(candidate);
    if (!normCandidate) return false;
    return expectedNorm.some(
      (exp) =>
        exp === normCandidate ||
        exp.includes(normCandidate) ||
        normCandidate.includes(exp),
    );
  });
}

function mapHardcoverSeriesDetection(
  book: HardcoverBookWithSeries,
  lang: SearchLangFilter,
): RawHardcoverSeriesDetection | null {
  const primaryEntry = (book.book_series ?? []).find(
    (entry) => Boolean(entry?.series?.name?.trim()),
  );
  const seriesName = primaryEntry?.series?.name?.trim();
  if (!primaryEntry || !seriesName) {
    return null;
  }

  const volumeNumber = parseHardcoverSeriesPosition(primaryEntry.position);
  const rawEntries = primaryEntry.series?.book_series ?? [];
  const knownVolumes: RawHardcoverSeriesKnownVolume[] = [];

  for (const volEntry of rawEntries) {
    const volBook = volEntry?.book;
    if (!volBook) continue;
    const edition = selectHardcoverEditionForLang(volBook, lang);
    const title = edition?.title?.trim() || volBook.title?.trim() || '';
    if (!title) continue;

    knownVolumes.push({
      title,
      authors: extractHardcoverAuthors(volBook.cached_contributors),
      volumeNumber: parseHardcoverSeriesPosition(volEntry.position),
      isbn: normalizeIsbn(edition?.isbn_13 ?? edition?.isbn_10 ?? null),
      coverUrl:
        extractHardcoverImageUrl(edition?.cached_image) ??
        extractHardcoverImageUrl(volBook.cached_image),
      externalRating: typeof volBook.rating === 'number' ? volBook.rating : null,
      externalRatingsCount:
        typeof volBook.ratings_count === 'number' ? volBook.ratings_count : null,
    });
  }

  return {
    seriesName,
    volumeNumber,
    knownVolumes,
  };
}

interface GoogleBooksIndustryIdentifier {
  type?: string;
  identifier?: string;
}

interface GoogleBooksVolume {
  id?: string;
  volumeInfo?: {
    title?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    description?: string;
    industryIdentifiers?: GoogleBooksIndustryIdentifier[];
    pageCount?: number;
    categories?: string[];
    averageRating?: number;
    ratingsCount?: number;
    imageLinks?: {
      large?: string;
      medium?: string;
      small?: string;
      thumbnail?: string;
      smallThumbnail?: string;
    };
    language?: string;
  };
}

interface GoogleBooksResponse {
  items?: GoogleBooksVolume[];
}

interface BrasilApiIsbnResponse {
  isbn?: string;
  title?: string;
  subtitle?: string | null;
  authors?: string[];
  publisher?: string | null;
  synopsis?: string | null;
  year?: number | null;
  page_count?: number | null;
  subjects?: string[] | null;
  cover_url?: string | null;
}

interface OpenLibrarySearchDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  isbn?: string[];
  language?: string[];
  publisher?: string[];
  first_publish_year?: number;
  number_of_pages_median?: number;
  subject?: string[];
  cover_i?: number;
  ratings_average?: number;
  ratings_count?: number;
}

interface OpenLibrarySearchResponse {
  docs?: OpenLibrarySearchDoc[];
}

function extractYear(rawDate: string | undefined): number | null {
  if (!rawDate) return null;
  const match = rawDate.match(/\b(\d{4})\b/);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isInteger(year) && year >= 1 && year <= 9999 ? year : null;
}

function pickGoogleIsbn(identifiers: GoogleBooksIndustryIdentifier[] | undefined): string | null {
  if (!identifiers || identifiers.length === 0) return null;
  const isbn13 = identifiers.find((id) => id.type === 'ISBN_13')?.identifier;
  if (isbn13) return normalizeIsbn(isbn13);
  const isbn10 = identifiers.find((id) => id.type === 'ISBN_10')?.identifier;
  if (isbn10) return normalizeIsbn(isbn10);
  for (const item of identifiers) {
    const normalized = normalizeIsbn(item.identifier);
    if (normalized) return normalized;
  }
  return null;
}

function mapGoogleVolume(volume: GoogleBooksVolume): RawExternalBook | null {
  const info = volume.volumeInfo;
  if (!info?.title?.trim()) return null;

  const coverUrl =
    info.imageLinks?.medium ??
    info.imageLinks?.large ??
    info.imageLinks?.thumbnail ??
    info.imageLinks?.small ??
    info.imageLinks?.smallThumbnail ??
    null;

  return {
    provider: 'google_books',
    externalId: volume.id ?? `gb-${info.title}`,
    title: info.title,
    authors: info.authors ?? [],
    isbn: pickGoogleIsbn(info.industryIdentifiers),
    language: info.language ?? null,
    publisher: info.publisher ?? null,
    publishedYear: extractYear(info.publishedDate),
    totalPages: typeof info.pageCount === 'number' && info.pageCount > 0 ? info.pageCount : null,
    synopsis: info.description ?? null,
    rawCategories: info.categories ?? [],
    coverUrl,
    externalRating: typeof info.averageRating === 'number' ? info.averageRating : null,
    externalRatingsCount: typeof info.ratingsCount === 'number' ? info.ratingsCount : null,
  };
}

function pickOpenLibraryIsbn(isbns: string[] | undefined, preferredIsbn?: string): string | null {
  if (preferredIsbn) {
    const normalizedPreferred = normalizeIsbn(preferredIsbn);
    if (normalizedPreferred) return normalizedPreferred;
  }
  if (!isbns || isbns.length === 0) return null;
  const isbn13 = isbns.map((code) => normalizeIsbn(code)).find((code) => code?.length === 13);
  if (isbn13) return isbn13;
  return isbns.map((code) => normalizeIsbn(code)).find((code) => Boolean(code)) ?? null;
}

function mapOpenLibraryDoc(
  doc: OpenLibrarySearchDoc,
  preferredIsbn?: string,
): RawExternalBook | null {
  if (!doc.title?.trim()) return null;

  const isbn = pickOpenLibraryIsbn(doc.isbn, preferredIsbn);
  const coverUrl =
    typeof doc.cover_i === 'number' && doc.cover_i > 0
      ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
      : null;

  const language =
    doc.language?.find((code) => code === 'por' || code === 'pt') ?? doc.language?.[0] ?? null;

  return {
    provider: 'open_library',
    externalId: doc.key ?? `ol-${doc.title}`,
    title: doc.title,
    authors: doc.author_name ?? [],
    isbn,
    language,
    publisher: doc.publisher?.[0] ?? null,
    publishedYear:
      typeof doc.first_publish_year === 'number' ? doc.first_publish_year : null,
    totalPages:
      typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
        ? doc.number_of_pages_median
        : null,
    synopsis: null,
    rawCategories: doc.subject ?? [],
    coverUrl,
    externalRating: typeof doc.ratings_average === 'number' ? doc.ratings_average : null,
    externalRatingsCount: typeof doc.ratings_count === 'number' ? doc.ratings_count : null,
  };
}

export interface HttpBookMetadataClientOptions {
  hardcoverApiToken?: string;
  googleBooksApiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const OPEN_LIBRARY_FIELDS =
  'key,title,author_name,isbn,language,publisher,first_publish_year,number_of_pages_median,subject,cover_i,ratings_average,ratings_count';

export function createHttpBookMetadataClient(
  options: HttpBookMetadataClientOptions = {},
): BookMetadataClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const hardcoverAuthHeader = normalizeHardcoverAuthorization(options.hardcoverApiToken);
  const apiKey = options.googleBooksApiKey?.trim() || undefined;

  async function queryHardcover<T>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    if (!hardcoverAuthHeader) {
      throw new HardcoverUnavailableError(
        'missing_token',
        'Variável HARDCOVER_API_TOKEN não configurada no servidor.',
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(HARDCOVER_GRAPHQL_URL, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          authorization: hardcoverAuthHeader,
        },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });

      if (response.status === 429) {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite de requisições da Hardcover atingido (HTTP 429).',
        );
      }

      if (!response.ok) {
        throw new HardcoverUnavailableError(
          'request_failed',
          `Erro HTTP ${response.status} ao consultar a Hardcover.`,
        );
      }

      const payload = (await response.json()) as HardcoverGraphqlResponse<T>;
      if (Array.isArray(payload.errors) && payload.errors.length > 0) {
        throw new HardcoverUnavailableError(
          'request_failed',
          payload.errors[0]?.message ?? 'Erro GraphQL retornado pela Hardcover.',
        );
      }

      if (!payload.data) {
        throw new HardcoverUnavailableError(
          'request_failed',
          'Resposta GraphQL vazia retornada pela Hardcover.',
        );
      }

      return payload.data;
    } catch (error) {
      if (error instanceof HardcoverUnavailableError) {
        throw error;
      }
      throw new HardcoverUnavailableError(
        'request_failed',
        error instanceof Error ? error.message : 'Falha de rede ao consultar a Hardcover.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchJson<T>(url: string, allow404 = false): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: controller.signal,
      });

      if (allow404 && response.status === 404) {
        return null;
      }

      if (!response.ok) {
        throw new Error(`Erro HTTP ${response.status} ao consultar ${url}`);
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async searchHardcover(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]> {
      const searchData = await queryHardcover<{ search?: { ids?: Array<string | number> } }>(
        HARDCOVER_SEARCH_QUERY,
        {
          query,
          perPage: lang === 'pt' ? 20 : 10,
        },
      );

      const orderedIds = (searchData.search?.ids ?? [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0);

      if (orderedIds.length === 0) {
        return [];
      }

      const booksData = await queryHardcover<{ books?: HardcoverBookWithSeries[] }>(
        HARDCOVER_BOOKS_BY_IDS_QUERY,
        { ids: orderedIds },
      );

      const bookById = new Map<number, HardcoverBookWithSeries>();
      for (const book of booksData.books ?? []) {
        const numericId = Number(book.id);
        if (Number.isInteger(numericId) && numericId > 0) {
          bookById.set(numericId, book);
        }
      }

      const results: RawExternalBook[] = [];
      for (const id of orderedIds) {
        const book = bookById.get(id);
        if (!book) continue;
        const edition = selectHardcoverEditionForLang(book, lang);
        const series = mapHardcoverSeriesDetection(book, lang);
        const mapped = mapHardcoverBook(book, edition, undefined, undefined, series);
        if (mapped) {
          results.push(mapped);
        }
      }

      return results;
    },

    async searchHardcoverCovers(query: string): Promise<RawExternalBook[]> {
      const searchData = await queryHardcover<{ search?: { ids?: Array<string | number> } }>(
        HARDCOVER_SEARCH_QUERY,
        {
          query,
          perPage: 10,
        },
      );

      const orderedIds = (searchData.search?.ids ?? [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0);

      if (orderedIds.length === 0) {
        return [];
      }

      const booksData = await queryHardcover<{ books?: HardcoverBook[] }>(
        HARDCOVER_COVERS_BY_IDS_QUERY,
        { ids: orderedIds },
      );

      const bookById = new Map<number, HardcoverBook>();
      for (const book of booksData.books ?? []) {
        const numericId = Number(book.id);
        if (Number.isInteger(numericId) && numericId > 0) {
          bookById.set(numericId, book);
        }
      }

      const ptCovers: RawExternalBook[] = [];
      const otherCovers: RawExternalBook[] = [];

      for (const id of orderedIds) {
        const book = bookById.get(id);
        if (!book) continue;

        const editionsWithCover = (book.editions ?? []).filter((edition) =>
          Boolean(extractHardcoverImageUrl(edition.cached_image)),
        );

        if (editionsWithCover.length > 0) {
          const sortedPt = editionsWithCover
            .filter(isPortugueseHardcoverEdition)
            .sort((a, b) => scoreHardcoverEdition(b, book) - scoreHardcoverEdition(a, book));
          const sortedOther = editionsWithCover
            .filter((edition) => !isPortugueseHardcoverEdition(edition))
            .sort((a, b) => scoreHardcoverEdition(b, book) - scoreHardcoverEdition(a, book));

          sortedPt.forEach((edition, idx) => {
            const mapped = mapHardcoverBook(
              book,
              edition,
              undefined,
              `${id}-ed-${edition.id ?? `pt-${idx}`}`,
            );
            if (mapped) ptCovers.push(mapped);
          });

          sortedOther.forEach((edition, idx) => {
            const mapped = mapHardcoverBook(
              book,
              edition,
              undefined,
              `${id}-ed-${edition.id ?? `other-${idx}`}`,
            );
            if (mapped) otherCovers.push(mapped);
          });
          continue;
        }

        if (extractHardcoverImageUrl(book.cached_image)) {
          const mapped = mapHardcoverBook(book, null, undefined, `${id}-work`);
          if (mapped) otherCovers.push(mapped);
        }
      }

      return [...ptCovers, ...otherCovers];
    },

    async lookupHardcoverByIsbn(isbn: string): Promise<RawExternalBook | null> {
      const data = await queryHardcover<{ editions?: HardcoverEditionWithBook[] }>(
        HARDCOVER_EDITION_BY_ISBN_QUERY,
        { isbn },
      );

      const editions = data.editions ?? [];
      if (editions.length === 0) {
        return null;
      }

      const bestEdition = pickBestHardcoverEdition(editions) as HardcoverEditionWithBook | null;
      if (!bestEdition) return null;

      const book = bestEdition.book ?? {};
      const seriesLang: SearchLangFilter = isPortugueseHardcoverEdition(bestEdition) ? 'pt' : 'all';
      const series = mapHardcoverSeriesDetection(book, seriesLang);
      return mapHardcoverBook(book, bestEdition, isbn, undefined, series);
    },

    async detectHardcoverSeries(
      input: SeriesDetectionQuery,
    ): Promise<RawHardcoverSeriesDetection | null> {
      const query = [input.title.trim(), input.authors[0]?.trim() ?? '']
        .filter(Boolean)
        .join(' ')
        .trim();
      if (!query) {
        return null;
      }

      const searchData = await queryHardcover<{ search?: { ids?: Array<string | number> } }>(
        HARDCOVER_SEARCH_QUERY,
        {
          query,
          perPage: 10,
        },
      );

      const orderedIds = (searchData.search?.ids ?? [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0);

      if (orderedIds.length === 0) {
        return null;
      }

      const booksData = await queryHardcover<{ books?: HardcoverBookWithSeries[] }>(
        HARDCOVER_SERIES_BY_BOOK_IDS_QUERY,
        { ids: orderedIds },
      );

      const bookById = new Map<number, HardcoverBookWithSeries>();
      for (const book of booksData.books ?? []) {
        const numericId = Number(book.id);
        if (Number.isInteger(numericId) && numericId > 0) {
          bookById.set(numericId, book);
        }
      }

      const orderedBooks = orderedIds
        .map((id) => bookById.get(id))
        .filter((book): book is HardcoverBookWithSeries => Boolean(book));

      if (orderedBooks.length === 0) {
        return null;
      }

      const lang: SearchLangFilter = isPortugueseQueryLanguage(input.language) ? 'pt' : 'all';

      // Prefere o primeiro candidato compatível com o Autor que possua book_series
      for (const candidate of orderedBooks) {
        const candidateAuthors = extractHardcoverAuthors(candidate.cached_contributors);
        if (!authorsOverlapHardcover(input.authors, candidateAuthors)) {
          continue;
        }
        const detected = mapHardcoverSeriesDetection(candidate, lang);
        if (detected) {
          return detected;
        }
      }

      return null;
    },

    async searchGoogleBooks(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]> {
      const params = new URLSearchParams({
        q: query,
        maxResults: lang === 'pt' ? '40' : '10',
        printType: 'books',
      });
      if (lang === 'pt') {
        params.set('langRestrict', 'pt');
      }
      if (apiKey) {
        params.set('key', apiKey);
      }

      const data = await fetchJson<GoogleBooksResponse>(
        `https://www.googleapis.com/books/v1/volumes?${params.toString()}`,
      );
      if (!data?.items) return [];

      return data.items
        .map(mapGoogleVolume)
        .filter((item): item is RawExternalBook => item !== null);
    },

    async lookupGoogleBooksByIsbn(isbn: string): Promise<RawExternalBook | null> {
      const params = new URLSearchParams({
        q: `isbn:${isbn}`,
        maxResults: '5',
      });
      if (apiKey) {
        params.set('key', apiKey);
      }

      const data = await fetchJson<GoogleBooksResponse>(
        `https://www.googleapis.com/books/v1/volumes?${params.toString()}`,
      );
      const first = data?.items?.map(mapGoogleVolume).find((item) => item !== null);
      return first ?? null;
    },

    async lookupBrasilApiByIsbn(isbn: string): Promise<RawExternalBook | null> {
      const data = await fetchJson<BrasilApiIsbnResponse>(
        `https://brasilapi.com.br/api/isbn/v1/${encodeURIComponent(isbn)}?providers=cbl`,
        true,
      );
      if (!data?.title?.trim()) return null;

      return {
        provider: 'brasilapi',
        externalId: `cbl-${data.isbn ?? isbn}`,
        title: data.title,
        authors: data.authors ?? [],
        isbn: normalizeIsbn(data.isbn ?? isbn),
        language: PORTUGUESE_LANGUAGE_LABEL,
        publisher: data.publisher ?? null,
        publishedYear: typeof data.year === 'number' ? data.year : null,
        totalPages:
          typeof data.page_count === 'number' && data.page_count > 0 ? data.page_count : null,
        synopsis: data.synopsis ?? null,
        rawCategories: data.subjects ?? [],
        coverUrl: data.cover_url ?? null,
        externalRating: null,
        externalRatingsCount: null,
      };
    },

    async searchOpenLibrary(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]> {
      const params = new URLSearchParams({
        q: lang === 'pt' ? `${query} language:por` : query,
        limit: '10',
        fields: OPEN_LIBRARY_FIELDS,
      });
      if (lang === 'pt') {
        params.set('lang', 'pt');
      }

      const data = await fetchJson<OpenLibrarySearchResponse>(
        `https://openlibrary.org/search.json?${params.toString()}`,
      );
      if (!data?.docs) return [];

      return data.docs
        .map((doc) => mapOpenLibraryDoc(doc))
        .filter((item): item is RawExternalBook => item !== null);
    },

    async lookupOpenLibraryByIsbn(isbn: string): Promise<RawExternalBook | null> {
      const params = new URLSearchParams({
        isbn,
        limit: '1',
        fields: OPEN_LIBRARY_FIELDS,
      });

      const data = await fetchJson<OpenLibrarySearchResponse>(
        `https://openlibrary.org/search.json?${params.toString()}`,
      );
      const first = data?.docs?.[0];
      if (!first) return null;
      return mapOpenLibraryDoc(first, isbn);
    },
  };
}
