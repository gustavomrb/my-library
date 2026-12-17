import {
  normalizeIsbn,
  PORTUGUESE_LANGUAGE_LABEL,
  type SearchLangFilter,
} from '../../shared/metadata.js';
import { createHardcoverMetadataClient, extractPublishedYear } from './hardcover-client.js';
import type { BookMetadataClient, RawExternalBook } from './types.js';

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
    publishedYear: extractPublishedYear(info.publishedDate),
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
  const apiKey = options.googleBooksApiKey?.trim() || undefined;
  const hardcoverClient = createHardcoverMetadataClient({
    apiToken: options.hardcoverApiToken,
    fetchImpl,
    timeoutMs,
  });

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
    ...hardcoverClient,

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
