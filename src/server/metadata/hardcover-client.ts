import {
  detectLanguageVariant,
  normalizeEditionFormat,
  normalizeReadingFormat,
} from '../../shared/editions.js';
import { normalizeIsbn, type SearchLangFilter } from '../../shared/metadata.js';
import { normalizeSearchText } from '../../shared/text.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type RawExternalBook,
  type RawExternalEdition,
  type RawExternalWorkWithEditions,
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

const HARDCOVER_EDITION_FIELDS = `
        id
        title
        subtitle
        edition_information
        edition_format
        reading_format_id
        reading_format {
          id
          format
        }
        isbn_13
        isbn_10
        pages
        audio_seconds
        release_date
        release_year
        users_count
        cached_image
        publisher {
          name
        }
        country {
          code2
          code3
          name
        }
        language {
          code2
          code3
          language
        }
`;

const HARDCOVER_BOOK_CORE_FIELDS = `
      id
      title
      description
      release_date
      pages
      rating
      ratings_count
      users_count
      editions_count
      book_status_id
      canonical_id
      cached_image
      cached_contributors
      cached_tags
`;

const HARDCOVER_BOOK_SERIES_SELECTION = `
      book_series {
        position
        featured
        compilation
        series {
          id
          name
          book_series(
            where: {
              featured: { _eq: true }
              compilation: { _eq: false }
              book: {
                compilation: { _eq: false }
                canonical_id: { _is_null: true }
                book_status_id: { _eq: 1 }
              }
            }
            order_by: { position: asc_nulls_last }
          ) {
            position
            featured
            compilation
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
                ${HARDCOVER_EDITION_FIELDS}
              }
            }
          }
        }
      }
`;

const HARDCOVER_COVERS_BY_IDS_QUERY = `
  query HardcoverCoversByIds($ids: [Int!]!) {
    books(where: { id: { _in: $ids } }) {
      ${HARDCOVER_BOOK_CORE_FIELDS}
      default_physical_edition_id
      default_cover_edition_id
      editions {
        ${HARDCOVER_EDITION_FIELDS}
      }
    }
  }
`;

const HARDCOVER_BOOKS_BY_IDS_QUERY = `
  query HardcoverBooksByIds($ids: [Int!]!) {
    books(where: { id: { _in: $ids } }) {
      ${HARDCOVER_BOOK_CORE_FIELDS}
      default_physical_edition_id
      default_cover_edition_id
      editions(order_by: { users_count: desc }, limit: 20) {
        ${HARDCOVER_EDITION_FIELDS}
      }
      ptEditions: editions(
        where: { language: { code2: { _in: ["pt", "pb"] } } }
        order_by: { users_count: desc }
        limit: 20
      ) {
        ${HARDCOVER_EDITION_FIELDS}
      }
    }
  }
`;

const HARDCOVER_WORK_EDITIONS_QUERY = `
  query HardcoverWorkEditions($bookId: Int!) {
    books(where: { id: { _eq: $bookId } }, limit: 1) {
      ${HARDCOVER_BOOK_CORE_FIELDS}
      default_physical_edition_id
      default_cover_edition_id
    }
    ptEditions: editions(
      where: { book_id: { _eq: $bookId }, language: { code2: { _in: ["pt", "pb"] } } }
      order_by: { users_count: desc }
      limit: 50
    ) {
      ${HARDCOVER_EDITION_FIELDS}
    }
    topEditions: editions(
      where: { book_id: { _eq: $bookId } }
      order_by: { users_count: desc }
      limit: 50
    ) {
      ${HARDCOVER_EDITION_FIELDS}
    }
  }
`;

const HARDCOVER_EDITION_BY_ISBN_SHALLOW_QUERY = `
  query HardcoverEditionByIsbn($isbn: String!) {
    editions(
      where: { _or: [{ isbn_13: { _eq: $isbn } }, { isbn_10: { _eq: $isbn } }] }
      limit: 5
    ) {
      ${HARDCOVER_EDITION_FIELDS}
      book {
        ${HARDCOVER_BOOK_CORE_FIELDS}
        canonical_id
        book_status_id
        default_physical_edition_id
        default_cover_edition_id
      }
    }
  }
`;

const HARDCOVER_EDITION_BY_ISBN_QUERY = `
  query HardcoverEditionByIsbn($isbn: String!) {
    editions(
      where: { _or: [{ isbn_13: { _eq: $isbn } }, { isbn_10: { _eq: $isbn } }] }
      limit: 5
    ) {
      ${HARDCOVER_EDITION_FIELDS}
      book {
        ${HARDCOVER_BOOK_CORE_FIELDS}
        ${HARDCOVER_BOOK_SERIES_SELECTION}
      }
    }
  }
`;

const HARDCOVER_SERIES_VOLUME_EDITION_FIELDS = `
        book_id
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
        country {
          code2
          code3
          name
        }
        language {
          code2
          code3
          language
        }
`;

// Passo 1 (profundidade <= 3): books -> book_series -> series
const HARDCOVER_BOOK_SERIES_LINKS_BY_IDS_QUERY = `
  query HardcoverBookSeriesLinksByIds($ids: [Int!]!) {
    books(where: { id: { _in: $ids } }) {
      id
      title
      cached_contributors
      book_series {
        position
        featured
        compilation
        series {
          id
          name
        }
      }
    }
  }
`;

// Passo 2 (profundidade <= 2): book_series -> book
const HARDCOVER_SERIES_VOLUMES_BY_SERIES_ID_QUERY = `
  query HardcoverSeriesVolumesBySeriesId($seriesId: Int!) {
    book_series(
      where: {
        series_id: { _eq: $seriesId }
        featured: { _eq: true }
        compilation: { _eq: false }
        book: {
          compilation: { _eq: false }
          canonical_id: { _is_null: true }
          book_status_id: { _eq: 1 }
        }
      }
      order_by: { position: asc_nulls_last }
      limit: 50
    ) {
      position
      featured
      compilation
      book {
        id
        title
        rating
        ratings_count
        cached_image
        cached_contributors
        default_physical_edition_id
        default_cover_edition_id
        compilation
        canonical_id
        state
        book_status_id
      }
    }
  }
`;

// Passo 3 PT (profundidade <= 2): editions -> publisher/country/language
const HARDCOVER_SERIES_VOLUME_EDITIONS_PT_QUERY = `
  query HardcoverSeriesVolumeEditionsPt($bookIds: [Int!]!, $limit: Int!) {
    ptEditions: editions(
      where: { book_id: { _in: $bookIds }, language: { code2: { _in: ["pt", "pb"] } } }
      order_by: { users_count: desc }
      limit: $limit
    ) {
      ${HARDCOVER_SERIES_VOLUME_EDITION_FIELDS}
    }
    editions(
      where: { book_id: { _in: $bookIds } }
      order_by: { users_count: desc }
      limit: $limit
    ) {
      ${HARDCOVER_SERIES_VOLUME_EDITION_FIELDS}
    }
  }
`;

// Passo 3 All (profundidade <= 2): editions -> publisher/country/language
const HARDCOVER_SERIES_VOLUME_EDITIONS_ALL_QUERY = `
  query HardcoverSeriesVolumeEditionsAll($bookIds: [Int!]!, $limit: Int!) {
    editions(
      where: { book_id: { _in: $bookIds } }
      order_by: { users_count: desc }
      limit: $limit
    ) {
      ${HARDCOVER_SERIES_VOLUME_EDITION_FIELDS}
    }
  }
`;

interface HardcoverLanguage {
  code2?: string | null;
  code3?: string | null;
  language?: string | null;
}

interface HardcoverCountry {
  code2?: string | null;
  code3?: string | null;
  name?: string | null;
}

interface HardcoverReadingFormat {
  id?: number | null;
  format?: string | null;
}

interface HardcoverEdition extends HardcoverEditionBase {
  book_id?: number | string | null;
}

interface HardcoverEditionBase {
  id?: number | string | null;
  title?: string | null;
  subtitle?: string | null;
  edition_information?: string | null;
  edition_format?: string | null;
  reading_format_id?: number | null;
  reading_format?: HardcoverReadingFormat | null;
  isbn_13?: string | null;
  isbn_10?: string | null;
  pages?: number | null;
  audio_seconds?: number | null;
  release_date?: string | null;
  release_year?: number | null;
  users_count?: number | null;
  cached_image?: unknown;
  publisher?: { name?: string | null } | null;
  country?: HardcoverCountry | null;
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
  users_count?: number | null;
  editions_count?: number | null;
  book_status_id?: number | null;
  canonical_id?: number | null;
  state?: string | null;
  cached_image?: unknown;
  cached_contributors?: unknown;
  cached_tags?: unknown;
  default_physical_edition_id?: number | null;
  default_cover_edition_id?: number | null;
  editions?: HardcoverEdition[] | null;
  ptEditions?: HardcoverEdition[] | null;
}

interface HardcoverEditionWithBook extends HardcoverEdition {
  book?: HardcoverBookWithSeries | null;
}

interface HardcoverSeriesVolumeEntry {
  position?: number | string | null;
  featured?: boolean | null;
  compilation?: boolean | null;
  book?: (HardcoverBook & {
    compilation?: boolean | null;
    canonical_id?: number | null;
    state?: string | null;
    book_status_id?: number | null;
  }) | null;
}

interface HardcoverBookSeriesEntry {
  position?: number | string | null;
  featured?: boolean | null;
  compilation?: boolean | null;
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

export function extractPublishedYear(rawDate: string | undefined): number | null {
  if (!rawDate) return null;
  const match = rawDate.match(/\b(\d{4})\b/);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isInteger(year) && year >= 1 && year <= 9999 ? year : null;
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

  interface ScoredTag {
    label: string;
    count: number | null;
    index: number;
  }

  const scored: ScoredTag[] = [];
  const collect = (items: unknown) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (typeof item === 'string' && item.trim()) {
        scored.push({ label: item.trim(), count: null, index: scored.length });
      } else if (typeof item === 'object' && item !== null) {
        const record = item as { tag?: unknown; name?: unknown; count?: unknown };
        const label =
          typeof record.tag === 'string' && record.tag.trim()
            ? record.tag.trim()
            : typeof record.name === 'string' && record.name.trim()
              ? record.name.trim()
              : null;
        if (!label) continue;
        const count =
          typeof record.count === 'number' && Number.isFinite(record.count)
            ? record.count
            : null;
        scored.push({ label, count, index: scored.length });
      }
    }
  };

  if (Array.isArray(cachedTags)) {
    collect(cachedTags);
  } else if (typeof cachedTags === 'object' && cachedTags !== null) {
    const record = cachedTags as Record<string, unknown>;
    if ('Genre' in record) collect(record.Genre);
    if ('genre' in record) collect(record.genre);
  }

  scored.sort((a, b) => {
    if (a.count !== null && b.count !== null && a.count !== b.count) {
      return b.count - a.count;
    }
    if (a.count !== null && b.count === null) return -1;
    if (a.count === null && b.count !== null) return 1;
    return a.index - b.index;
  });

  return scored.map((entry) => entry.label);
}

function isBrazilianPortugueseLanguage(edition: HardcoverEdition): boolean {
  const code2 = edition.language?.code2?.trim().toLowerCase();
  if (code2 === 'pb' || code2 === 'pt-br') return true;
  const code3 = edition.language?.code3?.trim().toLowerCase();
  if (code3 === 'pob') return true;
  const label = normalizeSearchText(edition.language?.language ?? '');
  return label.includes('portug') && (label.includes('br') || label.includes('brasil') || label.includes('brazil'));
}

function isPortugueseHardcoverEdition(edition: HardcoverEdition): boolean {
  if (isBrazilianPortugueseLanguage(edition)) return true;
  const code2 = edition.language?.code2?.trim().toLowerCase();
  if (code2 === 'pt') return true;
  const code3 = edition.language?.code3?.trim().toLowerCase();
  if (code3 === 'por') return true;
  const label = normalizeSearchText(edition.language?.language ?? '');
  return label.startsWith('portug');
}

function hasEditionIsbnPrefix(
  edition: HardcoverEdition,
  prefixes13: readonly string[],
  prefixes10: readonly string[],
): boolean {
  const isbn13 = normalizeIsbn(edition.isbn_13);
  if (isbn13 && prefixes13.some((prefix) => isbn13.startsWith(prefix))) {
    return true;
  }
  const isbn10 = normalizeIsbn(edition.isbn_10);
  if (isbn10 && isbn10.length === 10 && prefixes10.some((prefix) => isbn10.startsWith(prefix))) {
    return true;
  }
  return false;
}

function matchesEditionCountry(
  edition: HardcoverEdition,
  code2: string,
  code3: string,
  names: readonly string[],
): boolean {
  const countryCode2 = edition.country?.code2?.trim().toLowerCase();
  const countryCode3 = edition.country?.code3?.trim().toLowerCase();
  const countryName = normalizeSearchText(edition.country?.name ?? '');
  return countryCode2 === code2 || countryCode3 === code3 || names.includes(countryName);
}

function hasBrazilianIsbn(edition: HardcoverEdition): boolean {
  return hasEditionIsbnPrefix(edition, ['97885', '97865'], ['85', '65']);
}

function hasPortugalIsbn(edition: HardcoverEdition): boolean {
  return hasEditionIsbnPrefix(edition, ['978972', '978989'], ['972', '989']);
}

function isBrazilianCountry(edition: HardcoverEdition): boolean {
  return matchesEditionCountry(edition, 'br', 'bra', ['brazil', 'brasil']);
}

function isPortugalCountry(edition: HardcoverEdition): boolean {
  return matchesEditionCountry(edition, 'pt', 'prt', ['portugal']);
}

function scoreHardcoverEdition(
  edition: HardcoverEdition,
  book?: HardcoverBook,
  options?: { preferBrazil?: boolean },
): number {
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

  if (options?.preferBrazil) {
    const brIsbn = hasBrazilianIsbn(edition);
    if (brIsbn) score += 20;
    else if (hasPortugalIsbn(edition)) score -= 15;

    if (isBrazilianPortugueseLanguage(edition)) score += 8;

    if (isBrazilianCountry(edition)) score += 6;
    else if (!brIsbn && isPortugalCountry(edition)) score -= 6;
  }

  return score;
}

function pickBestHardcoverEdition(
  editions: readonly HardcoverEdition[],
  book?: HardcoverBook,
  options?: { preferBrazil?: boolean },
): HardcoverEdition | null {
  if (editions.length === 0) return null;
  let best = editions[0]!;
  let bestScore = scoreHardcoverEdition(best, book, options);
  for (let i = 1; i < editions.length; i += 1) {
    const candidate = editions[i]!;
    const score = scoreHardcoverEdition(candidate, book, options);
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
      return pickBestHardcoverEdition(ptEditions, book, { preferBrazil: true });
    }
  }

  return pickBestHardcoverEdition(editions, book);
}

function mergeUniqueHardcoverEditions(
  ...groups: ReadonlyArray<readonly HardcoverEdition[] | null | undefined>
): HardcoverEdition[] {
  const seen = new Set<string>();
  const merged: HardcoverEdition[] = [];
  for (const group of groups) {
    if (!group) continue;
    for (const edition of group) {
      const idKey =
        edition.id !== null && edition.id !== undefined ? String(edition.id) : null;
      if (idKey) {
        if (seen.has(idKey)) continue;
        seen.add(idKey);
      }
      merged.push(edition);
    }
  }
  return merged;
}

function mapHardcoverEdition(
  edition: HardcoverEdition,
  book: HardcoverBook,
  index: number,
  queryIsbn?: string,
): RawExternalEdition {
  const isbn13 = normalizeIsbn(edition.isbn_13 ?? null);
  const isbn10 = normalizeIsbn(edition.isbn_10 ?? null);
  const normalizedQueryIsbn = normalizeIsbn(queryIsbn ?? null);
  const isbn =
    normalizedQueryIsbn && (isbn13 === normalizedQueryIsbn || isbn10 === normalizedQueryIsbn)
      ? normalizedQueryIsbn
      : (isbn13 ?? isbn10 ?? null);
  const rawLang =
    edition.language?.code2?.trim() ||
    edition.language?.code3?.trim() ||
    edition.language?.language?.trim() ||
    null;

  const readingFormat = normalizeReadingFormat({
    readingFormatId: edition.reading_format_id ?? edition.reading_format?.id ?? null,
    readingFormatLabel: edition.reading_format?.format ?? null,
    editionFormat: edition.edition_format ?? null,
    editionInformation: edition.edition_information ?? null,
    audioSeconds: edition.audio_seconds ?? null,
  });

  const publishedYear =
    typeof edition.release_year === 'number' &&
    Number.isInteger(edition.release_year) &&
    edition.release_year >= 1 &&
    edition.release_year <= 9999
      ? edition.release_year
      : extractPublishedYear(edition.release_date ?? undefined);

  const totalPages =
    typeof edition.pages === 'number' && edition.pages > 0 ? edition.pages : null;
  const audioSeconds =
    typeof edition.audio_seconds === 'number' && edition.audio_seconds > 0
      ? edition.audio_seconds
      : null;

  const languageVariant = detectLanguageVariant({
    languageCode2: edition.language?.code2 ?? null,
    languageCode3: edition.language?.code3 ?? null,
    languageLabel: edition.language?.language ?? null,
    countryCode2: edition.country?.code2 ?? null,
    countryCode3: edition.country?.code3 ?? null,
    countryName: edition.country?.name ?? null,
    isbn,
  });

  return {
    editionId:
      edition.id !== null && edition.id !== undefined
        ? String(edition.id)
        : `hc-ed-${book.id ?? 'work'}-${index}`,
    title: edition.title?.trim() || book.title?.trim() || '',
    subtitle: edition.subtitle?.trim() || null,
    isbn,
    publisher: edition.publisher?.name?.trim() || null,
    publishedYear,
    totalPages,
    audioSeconds,
    language: rawLang,
    languageVariant,
    countryCode2: edition.country?.code2 ?? null,
    countryCode3: edition.country?.code3 ?? null,
    countryName: edition.country?.name ?? null,
    coverUrl: extractHardcoverImageUrl(edition.cached_image),
    readingFormat,
    editionFormat: normalizeEditionFormat(edition.edition_format ?? null, readingFormat),
    editionInformation: edition.edition_information?.trim() || null,
    usersCount:
      typeof edition.users_count === 'number' && Number.isFinite(edition.users_count)
        ? edition.users_count
        : null,
  };
}

function mapHardcoverWorkWithEditions(
  book: HardcoverBook,
  editions: readonly HardcoverEdition[],
  queryIsbn?: string,
): RawExternalWorkWithEditions | null {
  const workTitle = book.title?.trim() || editions[0]?.title?.trim() || '';
  if (!workTitle) return null;

  const workId =
    book.id !== null && book.id !== undefined ? String(book.id) : `hc-${workTitle}`;

  const mappedEditions = editions.map((edition, idx) =>
    mapHardcoverEdition(edition, book, idx, queryIsbn),
  );

  const editionsCount =
    typeof book.editions_count === 'number' && Number.isInteger(book.editions_count) && book.editions_count >= 0
      ? book.editions_count
      : mappedEditions.length > 0
        ? mappedEditions.length
        : null;

  return {
    provider: 'hardcover',
    workId,
    title: workTitle,
    authors: extractHardcoverAuthors(book.cached_contributors),
    synopsis: book.description ?? null,
    rawCategories: extractHardcoverTags(book.cached_tags),
    coverUrl: extractHardcoverImageUrl(book.cached_image),
    externalRating: typeof book.rating === 'number' ? book.rating : null,
    externalRatingsCount: typeof book.ratings_count === 'number' ? book.ratings_count : null,
    editionsCount,
    defaultPhysicalEditionId:
      book.default_physical_edition_id !== null && book.default_physical_edition_id !== undefined
        ? String(book.default_physical_edition_id)
        : null,
    defaultCoverEditionId:
      book.default_cover_edition_id !== null && book.default_cover_edition_id !== undefined
        ? String(book.default_cover_edition_id)
        : null,
    editions: mappedEditions,
  };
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
    publishedYear: extractPublishedYear(edition?.release_date ?? book.release_date ?? undefined),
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

function isOfficialHardcoverDuplicate(book: HardcoverBook): boolean {
  if (book.canonical_id !== undefined && book.canonical_id !== null) {
    return true;
  }
  if (book.state === 'duplicate') {
    return true;
  }
  if (typeof book.book_status_id === 'number' && book.book_status_id !== 1) {
    return true;
  }
  return false;
}

const STRONG_ACTIVITY_MIN_RATINGS = 50;
const STRONG_ACTIVITY_MIN_EDITIONS = 5;
const STRONG_ACTIVITY_MIN_USERS = 100;

const LEADING_TITLE_ARTICLES = new Set([
  'o',
  'a',
  'os',
  'as',
  'um',
  'uma',
  'uns',
  'umas',
  'the',
  'el',
  'la',
  'los',
  'las',
  'le',
  'les',
]);

const TITLE_NOISE_TOKENS = new Set([
  'de',
  'da',
  'do',
  'dos',
  'das',
  'em',
  'na',
  'no',
  'nas',
  'nos',
  'para',
  'por',
  'com',
  'e',
  'o',
  'a',
  'os',
  'as',
  'um',
  'uma',
  'the',
  'of',
  'and',
  'in',
  'to',
  'for',
  'ed',
  'edicao',
  'edition',
  'especial',
  'special',
  'definitiva',
  'ilustrada',
  'illustrated',
  'revisada',
  'revised',
  'ampliada',
  'colecionador',
  'bolso',
  'capa',
  'dura',
  'hardcover',
  'paperback',
  'brochura',
  'traducao',
  'original',
  'brasileira',
  'brasileiro',
  'brasil',
  'portugues',
  'portuguesa',
  'livro',
]);

function normalizeCoreTitle(raw: string): string {
  const cleaned = normalizeSearchText(raw)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const words = cleaned.split(' ');
  if (words.length > 1 && LEADING_TITLE_ARTICLES.has(words[0]!)) {
    return words.slice(1).join(' ');
  }
  return cleaned;
}

function extractMeaningfulTitleTokens(raw: string): string[] {
  const core = normalizeCoreTitle(raw);
  if (!core) return [];
  return Array.from(
    new Set(
      core
        .split(' ')
        .filter((token) => token.length >= 2 && !TITLE_NOISE_TOKENS.has(token)),
    ),
  );
}

function collectBookTitles(book: HardcoverBook): string[] {
  const titles = new Set<string>();
  const add = (value: string | null | undefined) => {
    const trimmed = value?.trim();
    if (trimmed) titles.add(trimmed);
  };
  add(book.title);
  for (const edition of book.ptEditions ?? []) {
    add(edition.title);
  }
  for (const edition of book.editions ?? []) {
    add(edition.title);
  }
  return Array.from(titles);
}

function computeTokenJaccard(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function shareHardcoverAuthor(a: HardcoverBook, b: HardcoverBook): boolean {
  const authorsA = extractHardcoverAuthors(a.cached_contributors)
    .map((name) => normalizeSearchText(name))
    .filter(Boolean);
  const authorsB = extractHardcoverAuthors(b.cached_contributors)
    .map((name) => normalizeSearchText(name))
    .filter(Boolean);
  if (authorsA.length === 0 || authorsB.length === 0) {
    return false;
  }
  return authorsA.some((nameA) =>
    authorsB.some(
      (nameB) =>
        nameA === nameB ||
        (nameA.length >= 4 && nameB.length >= 4 && (nameA.includes(nameB) || nameB.includes(nameA))),
    ),
  );
}

function isLowActivityHardcoverBook(book: HardcoverBook): boolean {
  const ratingsCount =
    typeof book.ratings_count === 'number' && Number.isFinite(book.ratings_count)
      ? book.ratings_count
      : 0;
  const editionsCount =
    typeof book.editions_count === 'number' && Number.isFinite(book.editions_count)
      ? book.editions_count
      : (book.ptEditions?.length ?? 0) + (book.editions?.length ?? 0);
  const usersCount =
    typeof book.users_count === 'number' && Number.isFinite(book.users_count)
      ? book.users_count
      : 0;

  return ratingsCount === 0 && editionsCount <= 2 && usersCount <= 5;
}

function hasStrongHardcoverActivity(book: HardcoverBook): boolean {
  const ratingsCount =
    typeof book.ratings_count === 'number' && Number.isFinite(book.ratings_count)
      ? book.ratings_count
      : 0;
  const editionsCount =
    typeof book.editions_count === 'number' && Number.isFinite(book.editions_count)
      ? book.editions_count
      : 0;
  const usersCount =
    typeof book.users_count === 'number' && Number.isFinite(book.users_count)
      ? book.users_count
      : 0;

  return (
    ratingsCount >= STRONG_ACTIVITY_MIN_RATINGS ||
    (editionsCount >= STRONG_ACTIVITY_MIN_EDITIONS && ratingsCount >= 10) ||
    usersCount >= STRONG_ACTIVITY_MIN_USERS
  );
}

function getHardcoverActivityScore(book: HardcoverBook): number {
  const ratingsCount =
    typeof book.ratings_count === 'number' && Number.isFinite(book.ratings_count)
      ? book.ratings_count
      : 0;
  const usersCount =
    typeof book.users_count === 'number' && Number.isFinite(book.users_count)
      ? book.users_count
      : 0;
  const editionsCount =
    typeof book.editions_count === 'number' && Number.isFinite(book.editions_count)
      ? book.editions_count
      : 0;
  return ratingsCount * 10 + usersCount * 2 + editionsCount;
}

function isTitleOrQueryCompatible(
  lowBook: HardcoverBook,
  mainBook: HardcoverBook,
  query: string,
): boolean {
  const lowTitles = collectBookTitles(lowBook);
  const mainTitles = collectBookTitles(mainBook);
  if (lowTitles.length === 0 || mainTitles.length === 0) {
    return false;
  }

  for (const lowTitle of lowTitles) {
    const lowCore = normalizeCoreTitle(lowTitle);
    const lowTokens = extractMeaningfulTitleTokens(lowTitle);
    if (lowCore.length < 2) continue;

    for (const mainTitle of mainTitles) {
      const mainCore = normalizeCoreTitle(mainTitle);
      if (mainCore.length < 2) continue;
      if (lowCore === mainCore) {
        return true;
      }
      const mainTokens = extractMeaningfulTitleTokens(mainTitle);
      if (computeTokenJaccard(lowTokens, mainTokens) >= 0.75) {
        return true;
      }
    }
  }

  // Fallback safeguard: query (minus author tokens) exactly matches a title/edition of mainBook
  const authorTokens = new Set<string>();
  for (const author of [
    ...extractHardcoverAuthors(lowBook.cached_contributors),
    ...extractHardcoverAuthors(mainBook.cached_contributors),
  ]) {
    for (const token of extractMeaningfulTitleTokens(author)) {
      authorTokens.add(token);
    }
  }
  const queryTokens = extractMeaningfulTitleTokens(query).filter(
    (token) => !authorTokens.has(token),
  );
  if (queryTokens.length > 0) {
    for (const mainTitle of mainTitles) {
      const mainTokens = extractMeaningfulTitleTokens(mainTitle);
      if (computeTokenJaccard(queryTokens, mainTokens) === 1) {
        return true;
      }
    }
  }

  return false;
}

function filterAndOrderHardcoverSearchBooks(
  books: readonly HardcoverBook[],
  query: string,
): HardcoverBook[] {
  const result = filterOfficialDuplicatesAndDeduplicate(books);

  for (let i = 0; i < result.length; i += 1) {
    const candidate = result[i]!;
    if (!isLowActivityHardcoverBook(candidate)) {
      continue;
    }

    let bestMatchIdx = -1;
    let bestMatchScore = -1;
    for (let j = i + 1; j < result.length; j += 1) {
      const later = result[j]!;
      if (!hasStrongHardcoverActivity(later)) continue;
      if (!shareHardcoverAuthor(candidate, later)) continue;
      if (!isTitleOrQueryCompatible(candidate, later, query)) continue;

      const score = getHardcoverActivityScore(later);
      if (score > bestMatchScore) {
        bestMatchScore = score;
        bestMatchIdx = j;
      }
    }

    if (bestMatchIdx !== -1) {
      const [promoted] = result.splice(bestMatchIdx, 1);
      result.splice(i, 0, promoted!);
      i += 1;
    }
  }

  return result;
}

function filterOfficialDuplicatesAndDeduplicate(
  books: readonly HardcoverBook[],
): HardcoverBook[] {
  const seenIds = new Set<string>();
  const filtered: HardcoverBook[] = [];
  for (const book of books) {
    if (isOfficialHardcoverDuplicate(book)) {
      continue;
    }
    if (book.id !== null && book.id !== undefined) {
      const idKey = String(book.id);
      if (seenIds.has(idKey)) {
        continue;
      }
      seenIds.add(idKey);
    }
    filtered.push(book);
  }
  return filtered;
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

function mapHardcoverSeriesKnownVolumeEntries(
  rawEntries: readonly HardcoverSeriesVolumeEntry[],
  lang: SearchLangFilter,
  includeExternalRef: boolean,
): RawHardcoverSeriesKnownVolume[] {
  const knownVolumes: RawHardcoverSeriesKnownVolume[] = [];

  for (const volEntry of rawEntries) {
    if (volEntry?.featured === false || volEntry?.compilation === true) continue;
    const volBook = volEntry?.book;
    if (!volBook) continue;
    if (
      volBook.compilation === true ||
      (volBook.canonical_id !== undefined && volBook.canonical_id !== null) ||
      volBook.state === 'duplicate' ||
      (typeof volBook.book_status_id === 'number' && volBook.book_status_id !== 1)
    ) {
      continue;
    }
    const edition = selectHardcoverEditionForLang(volBook, lang);
    const title = edition?.title?.trim() || volBook.title?.trim() || '';
    if (!title) continue;

    const workId =
      volBook.id !== null && volBook.id !== undefined && String(volBook.id).trim()
        ? String(volBook.id).trim()
        : null;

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
      ...(includeExternalRef && workId
        ? { externalProvider: 'hardcover' as const, externalWorkId: workId }
        : {}),
    });
  }

  return knownVolumes;
}

function mapHardcoverSeriesDetection(
  book: HardcoverBookWithSeries,
  lang: SearchLangFilter,
): RawHardcoverSeriesDetection | null {
  const validEntries = (book.book_series ?? []).filter((entry) =>
    Boolean(entry?.series?.name?.trim()),
  );
  const primaryEntry =
    validEntries.find((entry) => entry.featured !== false && entry.compilation !== true) ??
    validEntries[0];
  const seriesName = primaryEntry?.series?.name?.trim();
  if (!primaryEntry || !seriesName) {
    return null;
  }

  const volumeNumber = parseHardcoverSeriesPosition(primaryEntry.position);
  const rawEntries = primaryEntry.series?.book_series ?? [];
  const knownVolumes = mapHardcoverSeriesKnownVolumeEntries(rawEntries, lang, false);

  return {
    seriesName,
    volumeNumber,
    knownVolumes,
  };
}

export interface HardcoverClientOptions {
  apiToken?: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}

export type HardcoverMetadataClient = Pick<
  BookMetadataClient,
  | 'searchHardcover'
  | 'searchHardcoverWorks'
  | 'getHardcoverWorkEditions'
  | 'lookupHardcoverWorkByIsbn'
  | 'searchHardcoverCovers'
  | 'lookupHardcoverByIsbn'
  | 'detectHardcoverSeries'
>;

export function createHardcoverMetadataClient(
  options: HardcoverClientOptions,
): HardcoverMetadataClient {
  const { fetchImpl, timeoutMs } = options;
  const authHeader = normalizeHardcoverAuthorization(options.apiToken);

  async function queryHardcover<T>(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    if (!authHeader) {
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
          authorization: authHeader,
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

  async function searchAndFetchBooks<TBook extends { id?: number | string | null }>(
    query: string,
    perPage: number,
    booksByIdsQuery: string,
  ): Promise<TBook[]> {
    const searchData = await queryHardcover<{ search?: { ids?: Array<string | number> } }>(
      HARDCOVER_SEARCH_QUERY,
      { query, perPage },
    );

    const orderedIds = (searchData.search?.ids ?? [])
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0);

    if (orderedIds.length === 0) {
      return [];
    }

    const booksData = await queryHardcover<{ books?: TBook[] }>(booksByIdsQuery, {
      ids: orderedIds,
    });

    const bookById = new Map<number, TBook>();
    for (const book of booksData.books ?? []) {
      const numericId = Number(book.id);
      if (Number.isInteger(numericId) && numericId > 0) {
        bookById.set(numericId, book);
      }
    }

    return orderedIds
      .map((id) => bookById.get(id))
      .filter((book): book is TBook => Boolean(book));
  }

  return {
    async searchHardcoverWorks(
      query: string,
      lang: SearchLangFilter,
    ): Promise<RawExternalWorkWithEditions[]> {
      const rawBooks = await searchAndFetchBooks<HardcoverBook>(
        query,
        lang === 'pt' ? 20 : 10,
        HARDCOVER_BOOKS_BY_IDS_QUERY,
      );
      const orderedBooks = filterAndOrderHardcoverSearchBooks(rawBooks, query);

      const results: RawExternalWorkWithEditions[] = [];
      for (const book of orderedBooks) {
        const mergedEditions = mergeUniqueHardcoverEditions(book.ptEditions, book.editions);
        const mapped = mapHardcoverWorkWithEditions(book, mergedEditions);
        if (mapped) {
          results.push(mapped);
        }
      }

      return results;
    },

    async getHardcoverWorkEditions(
      workId: string,
      _lang: SearchLangFilter,
    ): Promise<RawExternalWorkWithEditions | null> {
      const numericId = Number(workId.trim());
      if (!Number.isInteger(numericId) || numericId <= 0) {
        return null;
      }

      const data = await queryHardcover<{
        books?: HardcoverBook[];
        ptEditions?: HardcoverEdition[];
        topEditions?: HardcoverEdition[];
      }>(HARDCOVER_WORK_EDITIONS_QUERY, { bookId: numericId });

      const book = data.books?.[0];
      if (!book) {
        return null;
      }

      const mergedEditions = mergeUniqueHardcoverEditions(data.ptEditions, data.topEditions);
      return mapHardcoverWorkWithEditions(book, mergedEditions);
    },

    async lookupHardcoverWorkByIsbn(
      isbn: string,
      _lang: SearchLangFilter = 'pt',
    ): Promise<RawExternalWorkWithEditions | null> {
      const step1 = await queryHardcover<{ editions?: HardcoverEditionWithBook[] }>(
        HARDCOVER_EDITION_BY_ISBN_SHALLOW_QUERY,
        { isbn },
      );

      const matchedEditions = step1.editions ?? [];
      if (matchedEditions.length === 0) {
        return null;
      }

      const bestEdition = pickBestHardcoverEdition(
        matchedEditions,
      ) as HardcoverEditionWithBook | null;
      if (!bestEdition) {
        return null;
      }

      const matchedBook = bestEdition.book ?? {};
      const canonicalId = Number(matchedBook.canonical_id);
      const bookId = Number(matchedBook.id);
      const targetBookId =
        Number.isInteger(canonicalId) && canonicalId > 0
          ? canonicalId
          : Number.isInteger(bookId) && bookId > 0
            ? bookId
            : null;

      if (!targetBookId) {
        return mapHardcoverWorkWithEditions(matchedBook, matchedEditions, isbn);
      }

      const step2 = await queryHardcover<{
        books?: HardcoverBook[];
        ptEditions?: HardcoverEdition[];
        topEditions?: HardcoverEdition[];
      }>(HARDCOVER_WORK_EDITIONS_QUERY, { bookId: targetBookId });

      const targetBook = step2.books?.[0] ?? matchedBook;
      const mergedEditions = mergeUniqueHardcoverEditions(
        [bestEdition],
        step2.ptEditions,
        step2.topEditions,
      );
      return mapHardcoverWorkWithEditions(targetBook, mergedEditions, isbn);
    },

    async searchHardcover(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]> {
      const rawBooks = await searchAndFetchBooks<HardcoverBook>(
        query,
        lang === 'pt' ? 20 : 10,
        HARDCOVER_BOOKS_BY_IDS_QUERY,
      );
      const orderedBooks = filterAndOrderHardcoverSearchBooks(rawBooks, query);

      const results: RawExternalBook[] = [];
      for (const book of orderedBooks) {
        const mergedEditions = mergeUniqueHardcoverEditions(book.ptEditions, book.editions);
        const edition = selectHardcoverEditionForLang({ ...book, editions: mergedEditions }, lang);
        const mapped = mapHardcoverBook(book, edition);
        if (mapped) {
          results.push(mapped);
        }
      }

      return results;
    },

    async searchHardcoverCovers(query: string): Promise<RawExternalBook[]> {
      const orderedBooks = await searchAndFetchBooks<HardcoverBook>(
        query,
        10,
        HARDCOVER_COVERS_BY_IDS_QUERY,
      );

      const ptCovers: RawExternalBook[] = [];
      const otherCovers: RawExternalBook[] = [];

      for (const book of orderedBooks) {
        const id = Number(book.id);
        const editionsWithCover = (book.editions ?? []).filter((edition) =>
          Boolean(extractHardcoverImageUrl(edition.cached_image)),
        );

        if (editionsWithCover.length > 0) {
          const sortedPt = editionsWithCover
            .filter(isPortugueseHardcoverEdition)
            .sort(
              (a, b) =>
                scoreHardcoverEdition(b, book, { preferBrazil: true }) -
                scoreHardcoverEdition(a, book, { preferBrazil: true }),
            );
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
      const lang: SearchLangFilter = isPortugueseQueryLanguage(input.language) ? 'pt' : 'all';
      const rawExternalWorkId = input.externalWorkId?.trim();
      const parsedWorkId = rawExternalWorkId ? Number(rawExternalWorkId) : NaN;

      let candidateBooks: HardcoverBookWithSeries[] = [];
      if (Number.isInteger(parsedWorkId) && parsedWorkId > 0) {
        const directData = await queryHardcover<{ books?: HardcoverBookWithSeries[] }>(
          HARDCOVER_BOOK_SERIES_LINKS_BY_IDS_QUERY,
          { ids: [parsedWorkId] },
        );
        candidateBooks = directData.books ?? [];
      } else {
        const query = [input.title.trim(), input.authors[0]?.trim() ?? '']
          .filter(Boolean)
          .join(' ')
          .trim();
        if (!query) {
          return null;
        }
        candidateBooks = await searchAndFetchBooks<HardcoverBookWithSeries>(
          query,
          10,
          HARDCOVER_BOOK_SERIES_LINKS_BY_IDS_QUERY,
        );
      }

      if (candidateBooks.length === 0) {
        return null;
      }

      let primaryEntry: HardcoverBookSeriesEntry | null = null;
      for (const candidate of candidateBooks) {
        if (!Number.isInteger(parsedWorkId) || parsedWorkId <= 0) {
          const candidateAuthors = extractHardcoverAuthors(candidate.cached_contributors);
          if (!authorsOverlapHardcover(input.authors, candidateAuthors)) {
            continue;
          }
        }
        const validEntries = (candidate.book_series ?? []).filter((entry) =>
          Boolean(entry?.series?.name?.trim()),
        );
        const foundEntry =
          validEntries.find((entry) => entry.featured !== false && entry.compilation !== true) ??
          validEntries[0] ??
          null;
        if (foundEntry) {
          primaryEntry = foundEntry;
          break;
        }
      }

      const seriesName = primaryEntry?.series?.name?.trim();
      const numericSeriesId = Number(primaryEntry?.series?.id);
      if (!primaryEntry || !seriesName) {
        return null;
      }

      const volumeNumber = parseHardcoverSeriesPosition(primaryEntry.position);
      if (!Number.isInteger(numericSeriesId) || numericSeriesId <= 0) {
        const fallbackEntries = primaryEntry.series?.book_series ?? [];
        return {
          seriesName,
          volumeNumber,
          knownVolumes: mapHardcoverSeriesKnownVolumeEntries(fallbackEntries, lang, true),
        };
      }

      // Passo 2 (profundidade <= 2): volumes da Série
      const volumesData = await queryHardcover<{ book_series?: HardcoverSeriesVolumeEntry[] }>(
        HARDCOVER_SERIES_VOLUMES_BY_SERIES_ID_QUERY,
        { seriesId: numericSeriesId },
      );
      const rawEntries = volumesData.book_series ?? [];

      const validBookIds = Array.from(
        new Set(
          rawEntries
            .filter((entry) => entry?.featured !== false && entry?.compilation !== true)
            .map((entry) => entry?.book)
            .filter((volBook): volBook is NonNullable<HardcoverSeriesVolumeEntry['book']> => {
              if (!volBook) return false;
              return (
                volBook.compilation !== true &&
                (volBook.canonical_id === undefined || volBook.canonical_id === null) &&
                volBook.state !== 'duplicate' &&
                (typeof volBook.book_status_id !== 'number' || volBook.book_status_id === 1)
              );
            })
            .map((volBook) => Number(volBook.id))
            .filter((id) => Number.isInteger(id) && id > 0),
        ),
      );

      // Passo 3 (profundidade <= 2): edições dos volumes para título/ISBN/capa no idioma desejado
      const editionsByBookId = new Map<number, HardcoverEdition[]>();
      if (validBookIds.length > 0) {
        const editionsLimit = Math.min(Math.max(validBookIds.length * 5, 50), 250);
        const editionsData = await queryHardcover<{
          ptEditions?: HardcoverEdition[];
          editions?: HardcoverEdition[];
        }>(
          lang === 'pt'
            ? HARDCOVER_SERIES_VOLUME_EDITIONS_PT_QUERY
            : HARDCOVER_SERIES_VOLUME_EDITIONS_ALL_QUERY,
          { bookIds: validBookIds, limit: editionsLimit },
        );

        const grouped = new Map<number, HardcoverEdition[]>();
        const pushEdition = (edition: HardcoverEdition) => {
          const bookId = Number(edition.book_id);
          if (!Number.isInteger(bookId) || bookId <= 0) return;
          const list = grouped.get(bookId);
          if (list) list.push(edition);
          else grouped.set(bookId, [edition]);
        };

        for (const ed of editionsData.ptEditions ?? []) pushEdition(ed);
        for (const ed of editionsData.editions ?? []) pushEdition(ed);

        for (const [bookId, list] of grouped.entries()) {
          editionsByBookId.set(bookId, mergeUniqueHardcoverEditions(list));
        }
      }

      const enrichedEntries: HardcoverSeriesVolumeEntry[] = rawEntries.map((entry) => {
        const volBook = entry.book;
        if (!volBook) return entry;
        const bookId = Number(volBook.id);
        const attachedEditions = Number.isInteger(bookId)
          ? (editionsByBookId.get(bookId) ?? [])
          : [];
        return {
          ...entry,
          book: {
            ...volBook,
            editions: attachedEditions,
          },
        };
      });

      return {
        seriesName,
        volumeNumber,
        knownVolumes: mapHardcoverSeriesKnownVolumeEntries(enrichedEntries, lang, true),
      };
    },
  };
}
