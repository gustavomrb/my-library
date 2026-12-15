import type { MetadataProvider, SearchLangFilter } from '../../shared/metadata.js';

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
  searchGoogleBooks(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  lookupGoogleBooksByIsbn(isbn: string): Promise<RawExternalBook | null>;
  lookupBrasilApiByIsbn(isbn: string): Promise<RawExternalBook | null>;
  searchOpenLibrary(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  lookupOpenLibraryByIsbn(isbn: string): Promise<RawExternalBook | null>;
}
