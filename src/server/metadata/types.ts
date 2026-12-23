import type { BookFormat } from '../../shared/books.js';
import type {
  LanguageVariant,
  MetadataProvider,
  SearchLangFilter,
} from '../../shared/metadata.js';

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
  series?: RawHardcoverSeriesDetection | null;
}

export interface SeriesDetectionQuery {
  readonly title: string;
  readonly authors: readonly string[];
  readonly language: string | null;
  readonly externalWorkId?: string | null;
}

export interface RawHardcoverSeriesKnownVolume {
  title: string;
  authors: string[];
  volumeNumber: number | null;
  isbn: string | null;
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalProvider?: MetadataProvider | null;
  externalWorkId?: string | null;
}

export interface RawHardcoverSeriesDetection {
  seriesName: string;
  volumeNumber: number | null;
  knownVolumes: RawHardcoverSeriesKnownVolume[];
}

export interface RawExternalEdition {
  editionId: string;
  title: string;
  subtitle: string | null;
  isbn: string | null;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  audioSeconds: number | null;
  language: string | null;
  languageVariant: LanguageVariant | null;
  countryCode2?: string | null;
  countryCode3?: string | null;
  countryName?: string | null;
  coverUrl: string | null;
  readingFormat: BookFormat | null;
  editionFormat: string | null;
  editionInformation?: string | null;
  usersCount: number | null;
}

export interface RawExternalWorkWithEditions {
  provider: MetadataProvider;
  workId: string;
  title: string;
  authors: string[];
  synopsis: string | null;
  rawCategories: string[];
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  editionsCount: number | null;
  defaultPhysicalEditionId?: string | null;
  defaultCoverEditionId?: string | null;
  editions: RawExternalEdition[];
}

export interface BookMetadataClient {
  searchHardcover(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  searchHardcoverWorks?(
    query: string,
    lang: SearchLangFilter,
  ): Promise<RawExternalWorkWithEditions[]>;
  getHardcoverWorkEditions?(
    workId: string,
    lang: SearchLangFilter,
  ): Promise<RawExternalWorkWithEditions | null>;
  lookupHardcoverWorkByIsbn?(
    isbn: string,
    lang?: SearchLangFilter,
  ): Promise<RawExternalWorkWithEditions | null>;
  searchHardcoverCovers(query: string): Promise<RawExternalBook[]>;
  lookupHardcoverByIsbn(isbn: string): Promise<RawExternalBook | null>;
  detectHardcoverSeries(input: SeriesDetectionQuery): Promise<RawHardcoverSeriesDetection | null>;
  searchGoogleBooks(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  lookupGoogleBooksByIsbn(isbn: string): Promise<RawExternalBook | null>;
  lookupBrasilApiByIsbn(isbn: string): Promise<RawExternalBook | null>;
  searchOpenLibrary(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]>;
  lookupOpenLibraryByIsbn(isbn: string): Promise<RawExternalBook | null>;
}
