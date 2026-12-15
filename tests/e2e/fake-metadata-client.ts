import type { BookMetadataClient, RawExternalBook } from '../../src/server/metadata/types.js';
import type { SearchLangFilter } from '../../src/shared/metadata.js';
import { normalizeSearchText } from '../../src/shared/text.js';

const DUNA_PT: RawExternalBook = {
  provider: 'google_books',
  externalId: 'gb-duna-pt',
  title: 'Duna',
  authors: ['Frank Herbert'],
  isbn: '9788576573135',
  language: 'pt',
  publisher: 'Aleph',
  publishedYear: 2017,
  totalPages: 680,
  synopsis: 'Uma jornada épica no planeta desértico Arrakis em disputa pela especiaria.',
  rawCategories: ['Fiction / Science Fiction / Space Opera', 'Fiction / Classics'],
  coverUrl: '/icon.svg?cover=duna-pt',
  externalRating: 4.7,
  externalRatingsCount: 3420,
};

const DUNE_EN: RawExternalBook = {
  provider: 'google_books',
  externalId: 'gb-dune-en',
  title: 'Dune (English Edition)',
  authors: ['Frank Herbert'],
  isbn: '9780441172719',
  language: 'en',
  publisher: 'Ace Books',
  publishedYear: 1990,
  totalPages: 896,
  synopsis: 'Set on the desert planet Arrakis, Dune is the story of Paul Atreides.',
  rawCategories: ['Science Fiction', 'Classics'],
  coverUrl: '/icon.svg?cover=dune-en',
  externalRating: 4.5,
  externalRatingsCount: 9100,
};

const QUARTO_DE_DESPEJO: RawExternalBook = {
  provider: 'google_books',
  externalId: 'gb-quarto-de-despejo',
  title: 'Quarto de Despejo',
  authors: ['Carolina Maria de Jesus'],
  isbn: '9788508171279',
  language: 'pt',
  publisher: 'Ática',
  publishedYear: 2014,
  totalPages: 200,
  synopsis: 'O diário real do cotidiano na favela do Canindé registrado nos cadernos de Carolina.',
  rawCategories: ['Biography & Autobiography / Personal Memoirs', 'History'],
  coverUrl: '/icon.svg',
  externalRating: 4.8,
  externalRatingsCount: 2450,
};

const VIDAS_SECAS_CBL: RawExternalBook = {
  provider: 'brasilapi',
  externalId: 'cbl-9788535914849',
  title: 'Vidas Secas',
  authors: ['Graciliano Ramos'],
  isbn: '9788535914849',
  language: 'Português',
  publisher: 'Record',
  publishedYear: 2019,
  totalPages: 176,
  synopsis: 'A travessia de Fabiano, Sinhá Vitória e seus filhos pelo sertão nordestino.',
  rawCategories: ['Literatura brasileira', 'Clássicos'],
  coverUrl: null,
  externalRating: null,
  externalRatingsCount: null,
};

const VIDAS_SECAS_OL: RawExternalBook = {
  provider: 'open_library',
  externalId: '/works/OL-vidas-secas',
  title: 'Barren Lives',
  authors: ['Graciliano Ramos'],
  isbn: '9788535914849',
  language: 'por',
  publisher: 'Record',
  publishedYear: 1938,
  totalPages: null,
  synopsis: null,
  rawCategories: ['Classics'],
  coverUrl: '/icon.svg',
  externalRating: 4.4,
  externalRatingsCount: 820,
};

const MAR_CERULEO_OL: RawExternalBook = {
  provider: 'open_library',
  externalId: '/works/OL-mar-ceruleo',
  title: 'A Casa no Mar Cerúleo',
  authors: ['TJ Klune'],
  isbn: '9786555321456',
  language: 'por',
  publisher: 'Morro Branco',
  publishedYear: 2021,
  totalPages: 396,
  synopsis: 'Linus Baker recebe a missão de avaliar um orfanato muito especial à beira-mar.',
  rawCategories: ['Fantasy', 'Romance', 'Protected DAISY'],
  coverUrl: '/icon.svg',
  externalRating: 4.6,
  externalRatingsCount: 3120,
};

export function createE2eFakeMetadataClient(): BookMetadataClient {
  return {
    async searchGoogleBooks(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]> {
      const norm = normalizeSearchText(query);

      if (norm.includes('erro-provedores')) {
        throw new Error('Falha simulada no Google Books');
      }
      if (norm.includes('mar ceruleo')) {
        throw new Error('Cota simulada no Google Books (dispara fallback Open Library)');
      }
      if (norm.includes('duna') || norm.includes('dune')) {
        return lang === 'all' ? [DUNA_PT, DUNE_EN] : [DUNA_PT];
      }
      if (norm.includes('quarto de despejo') || norm.includes('carolina maria')) {
        return [QUARTO_DE_DESPEJO];
      }
      return [];
    },

    async lookupGoogleBooksByIsbn(isbn: string): Promise<RawExternalBook | null> {
      if (isbn === '9788576573135') return DUNA_PT;
      if (isbn === '9788508171279') return QUARTO_DE_DESPEJO;
      return null;
    },

    async lookupBrasilApiByIsbn(isbn: string): Promise<RawExternalBook | null> {
      if (isbn === '9788535914849') return VIDAS_SECAS_CBL;
      return null;
    },

    async searchOpenLibrary(query: string, _lang: SearchLangFilter): Promise<RawExternalBook[]> {
      const norm = normalizeSearchText(query);

      if (norm.includes('erro-provedores')) {
        throw new Error('Falha simulada na Open Library');
      }
      if (norm.includes('mar ceruleo')) {
        return [MAR_CERULEO_OL];
      }
      return [];
    },

    async lookupOpenLibraryByIsbn(isbn: string): Promise<RawExternalBook | null> {
      if (isbn === '9788535914849') return VIDAS_SECAS_OL;
      return null;
    },
  };
}
