import type { MetadataProvider, SearchLangFilter } from '../../shared/metadata.js';

export type HardcoverUnavailableReason = 'missing_token' | 'rate_limited' | 'request_failed';

export class HardcoverUnavailableError extends Error {
  readonly reason: HardcoverUnavailableReason;

  constructor(reason: HardcoverUnavailableReason, message: string) {
    super(message);
    this.name = 'HardcoverUnavailableError';
    this.reason = reason;
  }
}

export interface RawExternalBook {
  provider: MetadataProvider;
  externalId: string;
  title: string;
  authors: string[];
  isbn: string | null;
  language: string | null;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  synopsis: string | null;
  rawCategories: string[];
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
}

export interface BookMetadataClient {
  searchHardcover(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  searchHardcoverCovers(query: string): Promise<RawExternalBook[]>;
  lookupHardcoverByIsbn(isbn: string): Promise<RawExternalBook | null>;
  searchGoogleBooks(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  lookupGoogleBooksByIsbn(isbn: string): Promise<RawExternalBook | null>;
  lookupBrasilApiByIsbn(isbn: string): Promise<RawExternalBook | null>;
  searchOpenLibrary(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  lookupOpenLibraryByIsbn(isbn: string): Promise<RawExternalBook | null>;
}
