import { createHardcoverMetadataClient } from '../../src/server/metadata/hardcover-client.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type RawExternalBook,
  type RawExternalWorkWithEditions,
  type RawHardcoverSeriesDetection,
  type SeriesDetectionQuery,
} from '../../src/server/metadata/types.js';
import type { SearchLangFilter } from '../../src/shared/metadata.js';
import { normalizeSearchText } from '../../src/shared/text.js';

const DUNA_SERIES: RawHardcoverSeriesDetection = {
  seriesName: 'Crônicas de Duna',
  volumeNumber: 1,
  knownVolumes: [
    {
      title: 'Prelúdio de Arrakis',
      authors: ['Frank Herbert'],
      volumeNumber: 0.5,
      isbn: null,
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    },
    {
      title: 'Duna',
      authors: ['Frank Herbert'],
      volumeNumber: 1,
      isbn: '9788576573135',
      coverUrl: '/icon.svg?cover=duna-pt',
      externalRating: 4.7,
      externalRatingsCount: 3420,
      externalProvider: 'hardcover',
      externalWorkId: 'hc-work-duna',
    },
    {
      title: 'Contos do Deserto',
      authors: ['Frank Herbert'],
      volumeNumber: 1.5,
      isbn: null,
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    },
    {
      title: 'Messias de Duna',
      authors: ['Frank Herbert'],
      volumeNumber: 2,
      isbn: '9788576573142',
      coverUrl: '/icon.svg?cover=messias',
      externalRating: 4.35,
      externalRatingsCount: 9120,
      externalProvider: 'hardcover',
      externalWorkId: 'hc-work-messias',
    },
    {
      title: 'Apêndice de Arrakis',
      authors: ['Frank Herbert'],
      volumeNumber: null,
      isbn: null,
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    },
  ],
};

const DUNA_PT: RawExternalBook = {
  provider: 'hardcover',
  externalId: 'hc-duna-pt',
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
  series: DUNA_SERIES,
};

const DUNE_EN: RawExternalBook = {
  provider: 'hardcover',
  externalId: 'hc-dune-en',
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
  series: DUNA_SERIES,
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

const E2E_RECOMMENDATION_CATALOG: Array<{ needle: string; book: RawExternalBook }> = [
  {
    needle: 'circe',
    book: {
      provider: 'google_books',
      externalId: 'gb-circe',
      title: 'Circe',
      authors: ['Madeline Miller'],
      isbn: '9788542217001',
      language: 'pt',
      publisher: 'Planeta',
      publishedYear: 2019,
      totalPages: 368,
      synopsis: 'Na casa de Hélio, nasce Circe, uma ninfa que descobre o poder da feitiçaria.',
      rawCategories: ['Fantasy', 'Fiction'],
      coverUrl: '/icon.svg?cover=circe',
      externalRating: 4.6,
      externalRatingsCount: 1520,
    },
  },
  {
    needle: 'cancao de aquiles',
    book: {
      provider: 'google_books',
      externalId: 'gb-aquiles',
      title: 'A Canção de Aquiles',
      authors: ['Madeline Miller'],
      isbn: '9788542219128',
      language: 'pt',
      publisher: 'Planeta',
      publishedYear: 2020,
      totalPages: 392,
      synopsis: 'A história da amizade e do amor entre Pátroclo e o herói grego Aquiles.',
      rawCategories: ['Fantasy', 'Romance'],
      coverUrl: '/icon.svg?cover=aquiles',
      externalRating: 4.8,
      externalRatingsCount: 4120,
    },
  },
  {
    needle: 'mar sem estrelas',
    book: {
      provider: 'google_books',
      externalId: 'gb-mar-sem-estrelas',
      title: 'O Mar Sem Estrelas',
      authors: ['Erin Morgenstern'],
      isbn: '9788551005927',
      language: 'pt',
      publisher: 'Intrínseca',
      publishedYear: 2020,
      totalPages: 512,
      synopsis: 'Zachary encontra na biblioteca um livro misterioso que guarda uma passagem secreta.',
      rawCategories: ['Fantasy'],
      coverUrl: null,
      externalRating: 4.3,
      externalRatingsCount: 890,
    },
  },
  {
    needle: 'nome do vento',
    book: {
      provider: 'google_books',
      externalId: 'gb-nome-do-vento',
      title: 'O Nome do Vento',
      authors: ['Patrick Rothfuss'],
      isbn: '9788599296493',
      language: 'pt',
      publisher: 'Arqueiro',
      publishedYear: 2009,
      totalPages: 656,
      synopsis: 'A jornada de Kvothe, músico, mago e lenda viva, narrada em primeira pessoa.',
      rawCategories: ['Fantasy'],
      coverUrl: '/icon.svg?cover=nome-do-vento',
      externalRating: 4.7,
      externalRatingsCount: 5300,
    },
  },
  {
    needle: 'mao esquerda da escuridao',
    book: {
      provider: 'google_books',
      externalId: 'gb-mao-esquerda',
      title: 'A Mão Esquerda da Escuridão',
      authors: ['Ursula K. Le Guin'],
      isbn: '9788576572015',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2014,
      totalPages: 304,
      synopsis: 'Um emissário chega ao planeta gelado de Gethen em missão diplomática.',
      rawCategories: ['Science Fiction', 'Classics'],
      coverUrl: '/icon.svg?cover=mao-esquerda',
      externalRating: 4.5,
      externalRatingsCount: 2210,
    },
  },
  {
    needle: 'sombra do vento',
    book: {
      provider: 'google_books',
      externalId: 'gb-sombra-do-vento',
      title: 'A Sombra do Vento',
      authors: ['Carlos Ruiz Zafón'],
      isbn: '9788581050485',
      language: 'pt',
      publisher: 'Suma',
      publishedYear: 2007,
      totalPages: 400,
      synopsis: 'Em Barcelona, o jovem Daniel escolhe um livro raro no Cemitério dos Livros Esquecidos.',
      rawCategories: ['Mystery', 'Fiction'],
      coverUrl: '/icon.svg?cover=sombra-do-vento',
      externalRating: 4.7,
      externalRatingsCount: 3890,
    },
  },
  {
    needle: 'pachinko',
    book: {
      provider: 'google_books',
      externalId: 'gb-pachinko',
      title: 'Pachinko',
      authors: ['Min Jin Lee'],
      isbn: '9788551006375',
      language: 'pt',
      publisher: 'Intrínseca',
      publishedYear: 2020,
      totalPages: 528,
      synopsis: 'A saga de quatro gerações de uma família coreana no Japão do século XX.',
      rawCategories: ['Fiction', 'History'],
      coverUrl: '/icon.svg?cover=pachinko',
      externalRating: 4.6,
      externalRatingsCount: 2740,
    },
  },
  {
    needle: 'conto da aia',
    book: {
      provider: 'google_books',
      externalId: 'gb-conto-da-aia',
      title: 'O Conto da Aia',
      authors: ['Margaret Atwood'],
      isbn: '9788532520661',
      language: 'pt',
      publisher: 'Rocco',
      publishedYear: 2017,
      totalPages: 368,
      synopsis: 'Em Gilead, Offred luta para preservar sua memória e sua liberdade.',
      rawCategories: ['Science Fiction', 'Classics'],
      coverUrl: '/icon.svg?cover=conto-da-aia',
      externalRating: 4.5,
      externalRatingsCount: 4100,
    },
  },
  {
    needle: 'priorado da laranjeira',
    book: {
      provider: 'google_books',
      externalId: 'gb-priorado',
      title: 'O Priorado da Laranjeira',
      authors: ['Samantha Shannon'],
      isbn: '9786555320183',
      language: 'pt',
      publisher: 'Plataforma21',
      publishedYear: 2020,
      totalPages: 848,
      synopsis: 'Um mundo dividido entre o Oriente e o Ocidente enfrenta o despertar de dragões.',
      rawCategories: ['Fantasy'],
      coverUrl: '/icon.svg?cover=priorado',
      externalRating: 4.4,
      externalRatingsCount: 1980,
    },
  },
  {
    needle: 'guerra da papoula',
    book: {
      provider: 'google_books',
      externalId: 'gb-papoula',
      title: 'A Guerra da Papoula',
      authors: ['R. F. Kuang'],
      isbn: '9786555603507',
      language: 'pt',
      publisher: 'Intrínseca',
      publishedYear: 2022,
      totalPages: 544,
      synopsis: 'Rin conquista uma vaga na academia militar mais prestigiada do Império Nikara.',
      rawCategories: ['Fantasy'],
      coverUrl: '/icon.svg?cover=papoula',
      externalRating: 4.5,
      externalRatingsCount: 1640,
    },
  },
  {
    needle: 'jardim secreto',
    book: {
      provider: 'google_books',
      externalId: 'gb-jardim-secreto',
      title: 'O Jardim Secreto',
      authors: ['Frances Hodgson Burnett'],
      isbn: '9788537817711',
      language: 'pt',
      publisher: 'Zahar',
      publishedYear: 2018,
      totalPages: 312,
      synopsis: 'Mary Lennox descobre um jardim trancado há dez anos na mansão de seu tio.',
      rawCategories: ['Classics'],
      coverUrl: '/icon.svg?cover=jardim-secreto',
      externalRating: 4.6,
      externalRatingsCount: 2150,
    },
  },
];

const MESSIAS_WORK_WITH_EDITIONS: RawExternalWorkWithEditions = {
  provider: 'hardcover',
  workId: 'hc-work-messias',
  title: 'Messias de Duna',
  authors: ['Frank Herbert'],
  synopsis: 'Doze anos após a vitória em Arrakis, Paul Atreides enfrenta conspirações imperiais.',
  rawCategories: ['Fiction / Science Fiction'],
  coverUrl: '/icon.svg?cover=messias',
  externalRating: 4.35,
  externalRatingsCount: 9120,
  editionsCount: 42,
  defaultPhysicalEditionId: 'hc-ed-messias-br',
  defaultCoverEditionId: 'hc-ed-messias-br',
  editions: [
    {
      editionId: 'hc-ed-messias-br',
      title: 'Messias de Duna',
      subtitle: null,
      isbn: '9788576573142',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 272,
      audioSeconds: null,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=messias',
      readingFormat: 'fisico',
      editionFormat: 'Brochura',
      usersCount: 380,
    },
    {
      editionId: 'hc-ed-messias-ebook',
      title: 'Messias de Duna (E-book)',
      subtitle: null,
      isbn: '9788576579007',
      publisher: 'Aleph Digital',
      publishedYear: 2019,
      totalPages: 272,
      audioSeconds: null,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=messias-ebook',
      readingFormat: 'ebook',
      editionFormat: 'E-book',
      usersCount: 140,
    },
  ],
};

const DUNA_WORK_WITH_EDITIONS: RawExternalWorkWithEditions = {
  provider: 'hardcover',
  workId: 'hc-work-duna',
  title: 'Duna',
  authors: ['Frank Herbert'],
  synopsis: 'Uma jornada épica no planeta desértico Arrakis em disputa pela especiaria.',
  rawCategories: ['Fiction / Science Fiction / Space Opera', 'Fiction / Classics'],
  coverUrl: '/icon.svg?cover=duna-pt',
  externalRating: 4.7,
  externalRatingsCount: 3420,
  editionsCount: 656,
  defaultPhysicalEditionId: 'hc-ed-duna-br',
  defaultCoverEditionId: 'hc-ed-duna-br',
  editions: [
    {
      editionId: 'hc-ed-duna-br',
      title: 'Duna',
      subtitle: 'Edição de luxo',
      isbn: '9788576573135',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      audioSeconds: null,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=duna-pt',
      readingFormat: 'fisico',
      editionFormat: 'Capa dura',
      usersCount: 420,
    },
    {
      editionId: 'hc-ed-duna-audio',
      title: 'Duna (Audiolivro)',
      subtitle: null,
      isbn: '9786555550001',
      publisher: 'Tocalivros',
      publishedYear: 2021,
      totalPages: null,
      audioSeconds: 30600,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=duna-audio',
      readingFormat: 'audiobook',
      editionFormat: 'Audiobook',
      usersCount: 95,
    },
    {
      editionId: 'hc-ed-duna-pt-pt',
      title: 'Duna (Edição Portuguesa)',
      subtitle: null,
      isbn: '9789722351234',
      publisher: 'Saída de Emergência',
      publishedYear: 2019,
      totalPages: 640,
      audioSeconds: null,
      language: 'pt',
      languageVariant: 'pt-PT',
      countryCode2: 'PT',
      countryName: 'Portugal',
      coverUrl: '/icon.svg?cover=duna-ptpt',
      readingFormat: 'fisico',
      editionFormat: 'Brochura',
      usersCount: 80,
    },
    {
      editionId: 'hc-ed-duna-empty',
      title: 'Duna (Incompleta)',
      subtitle: null,
      isbn: null,
      publisher: null,
      publishedYear: null,
      totalPages: null,
      audioSeconds: null,
      language: 'pt',
      languageVariant: null,
      coverUrl: null,
      readingFormat: null,
      editionFormat: null,
      usersCount: 0,
    },
    {
      editionId: 'hc-ed-dune-en',
      title: 'Dune (English Edition)',
      subtitle: null,
      isbn: '9780441172719',
      publisher: 'Ace Books',
      publishedYear: 1990,
      totalPages: 896,
      audioSeconds: null,
      language: 'en',
      languageVariant: null,
      countryCode2: 'US',
      countryName: 'United States',
      coverUrl: '/icon.svg?cover=dune-en',
      readingFormat: 'fisico',
      editionFormat: 'Brochura',
      usersCount: 15200,
    },
  ],
};

const CIRCE_WORK_WITH_EDITIONS: RawExternalWorkWithEditions = {
  provider: 'hardcover',
  workId: 'hc-work-circe',
  title: 'Circe',
  authors: ['Madeline Miller'],
  synopsis: 'Na casa de Hélio, nasce Circe, uma ninfa que descobre o poder da feitiçaria.',
  rawCategories: ['Fantasy', 'Fiction'],
  coverUrl: '/icon.svg?cover=circe',
  externalRating: 4.6,
  externalRatingsCount: 1520,
  editionsCount: 2,
  defaultPhysicalEditionId: 'hc-ed-circe-br',
  defaultCoverEditionId: 'hc-ed-circe-br',
  editions: [
    {
      editionId: 'hc-ed-circe-br',
      title: 'Circe',
      subtitle: null,
      isbn: '9788542217001',
      publisher: 'Planeta',
      publishedYear: 2019,
      totalPages: 368,
      audioSeconds: null,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=circe',
      readingFormat: 'fisico',
      editionFormat: 'Capa dura',
      usersCount: 420,
    },
    {
      editionId: 'hc-ed-circe-ebook',
      title: 'Circe (Edição Digital)',
      subtitle: null,
      isbn: '9788542217018',
      publisher: 'Planeta Digital',
      publishedYear: 2020,
      totalPages: 368,
      audioSeconds: null,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=circe-ebook',
      readingFormat: 'ebook',
      editionFormat: 'E-book',
      usersCount: 210,
    },
  ],
};

const AQUILES_WORK_WITH_EDITIONS: RawExternalWorkWithEditions = {
  provider: 'hardcover',
  workId: 'hc-work-aquiles',
  title: 'A Canção de Aquiles',
  authors: ['Madeline Miller'],
  synopsis: 'A história da amizade e do amor entre Pátroclo e o herói grego Aquiles.',
  rawCategories: ['Fantasy', 'Romance'],
  coverUrl: '/icon.svg?cover=aquiles',
  externalRating: 4.8,
  externalRatingsCount: 4120,
  editionsCount: 2,
  defaultPhysicalEditionId: 'hc-ed-aquiles-br',
  defaultCoverEditionId: 'hc-ed-aquiles-br',
  editions: [
    {
      editionId: 'hc-ed-aquiles-br',
      title: 'A Canção de Aquiles',
      subtitle: null,
      isbn: '9788542219128',
      publisher: 'Planeta',
      publishedYear: 2020,
      totalPages: 392,
      audioSeconds: null,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=aquiles',
      readingFormat: 'fisico',
      editionFormat: 'Brochura',
      usersCount: 510,
    },
    {
      editionId: 'hc-ed-aquiles-audio',
      title: 'A Canção de Aquiles (Audiolivro)',
      subtitle: null,
      isbn: '9788542219135',
      publisher: 'Storytel',
      publishedYear: 2021,
      totalPages: null,
      audioSeconds: 32400,
      language: 'pt',
      languageVariant: 'pt-BR',
      countryCode2: 'BR',
      countryName: 'Brazil',
      coverUrl: '/icon.svg?cover=aquiles-audio',
      readingFormat: 'audiobook',
      editionFormat: 'Audiobook',
      usersCount: 180,
    },
  ],
};

const WORK_WITHOUT_EDITIONS: RawExternalWorkWithEditions = {
  provider: 'hardcover',
  workId: 'hc-work-sem-edicoes',
  title: 'Obra Sem Edições',
  authors: [],
  synopsis: null,
  rawCategories: [],
  coverUrl: null,
  externalRating: null,
  externalRatingsCount: null,
  editionsCount: 0,
  editions: [],
};

const WORK_ALL_EMPTY_EDITIONS: RawExternalWorkWithEditions = {
  provider: 'hardcover',
  workId: 'hc-work-edicoes-vazias',
  title: 'Obra Edições Vazias',
  authors: ['Autora Exemplo'],
  synopsis: null,
  rawCategories: [],
  coverUrl: null,
  externalRating: null,
  externalRatingsCount: null,
  editionsCount: 2,
  editions: [
    {
      editionId: 'hc-ed-empty-1',
      title: 'Obra Edições Vazias (1)',
      subtitle: null,
      isbn: null,
      publisher: null,
      publishedYear: null,
      totalPages: null,
      audioSeconds: null,
      language: 'pt',
      languageVariant: null,
      coverUrl: null,
      readingFormat: null,
      editionFormat: null,
      usersCount: 0,
    },
    {
      editionId: 'hc-ed-empty-2',
      title: 'Obra Edições Vazias (2)',
      subtitle: null,
      isbn: null,
      publisher: null,
      publishedYear: null,
      totalPages: null,
      audioSeconds: null,
      language: 'pt',
      languageVariant: null,
      coverUrl: null,
      readingFormat: null,
      editionFormat: null,
      usersCount: 0,
    },
  ],
};

const WORK_SINGLE_EN_EDITION: RawExternalWorkWithEditions = {
  provider: 'hardcover',
  workId: 'hc-work-edicao-unica',
  title: 'Only English Work',
  authors: ['Jane Doe'],
  synopsis: null,
  rawCategories: [],
  coverUrl: '/icon.svg?cover=only-en',
  externalRating: 4.2,
  externalRatingsCount: 150,
  editionsCount: 1,
  editions: [
    {
      editionId: 'hc-ed-only-en',
      title: 'Only English Edition',
      subtitle: null,
      isbn: '9780000000002',
      publisher: 'Penguin',
      publishedYear: 2022,
      totalPages: 320,
      audioSeconds: null,
      language: 'en',
      languageVariant: null,
      countryCode2: 'US',
      countryName: 'United States',
      coverUrl: '/icon.svg?cover=only-en',
      readingFormat: 'fisico',
      editionFormat: 'Brochura',
      usersCount: 120,
    },
  ],
};

const OPEN_LIBRARY_TITLE_ONLY: RawExternalBook = {
  provider: 'open_library',
  externalId: '/works/OL-titulo-apenas',
  title: 'Registro Apenas Título',
  authors: [],
  isbn: null,
  language: null,
  publisher: null,
  publishedYear: null,
  totalPages: null,
  synopsis: null,
  rawCategories: [],
  coverUrl: null,
  externalRating: null,
  externalRatingsCount: null,
};

const PEQUENO_PRINCIPE_FIXTURE_BOOKS = [
  {
    id: 999,
    title: 'O Pequeno Príncipe (Duplicata Oficial)',
    book_status_id: 4,
    canonical_id: 115005,
    state: 'duplicate',
    rating: 3.1,
    ratings_count: 2,
    users_count: 2,
    editions_count: 1,
    cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
    editions: [],
    ptEditions: [],
  },
  {
    id: 3196285,
    title: 'O Pequeno Príncipe',
    book_status_id: 1,
    canonical_id: null,
    state: 'normalized',
    rating: null,
    ratings_count: 0,
    users_count: 0,
    editions_count: 1,
    cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
    editions: [
      {
        id: 9001,
        title: 'O Pequeno Príncipe',
        isbn_13: '9786584956247',
        pages: 96,
        release_year: 2022,
        users_count: 0,
        cached_image: { url: '/icon.svg?cover=principe-dup' },
        publisher: { name: 'Dakasy' },
        country: { code2: 'BR', name: 'Brazil' },
        language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
      },
    ],
    ptEditions: [],
  },
  {
    id: 115005,
    title: 'The Little Prince',
    book_status_id: 1,
    canonical_id: null,
    state: 'normalized',
    rating: 4.23,
    ratings_count: 3836,
    users_count: 7164,
    editions_count: 656,
    cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
    editions: [
      {
        id: 1001,
        title: 'The Little Prince',
        isbn_13: '9780156012195',
        pages: 96,
        release_year: 2000,
        users_count: 5400,
        cached_image: { url: '/icon.svg?cover=little-prince-en' },
        publisher: { name: 'Harvest Books' },
        country: { code2: 'US', name: 'United States' },
        language: { code2: 'en', code3: 'eng', language: 'English' },
      },
    ],
    ptEditions: [
      {
        id: 1002,
        title: 'O Pequeno Príncipe',
        isbn_13: '9788595081512',
        pages: 96,
        release_year: 2018,
        users_count: 890,
        cached_image: { url: '/icon.svg?cover=pequeno-principe-br' },
        publisher: { name: 'HarperCollins' },
        country: { code2: 'BR', name: 'Brazil' },
        language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
      },
    ],
  },
];

const pequenoPrincipeHardcoverClient = createHardcoverMetadataClient({
  apiToken: 'e2e-fake-token',
  timeoutMs: 5000,
  fetchImpl: async (_input, init) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as {
      query?: string;
      variables?: { bookId?: number };
    };
    if (parsed.query?.includes('HardcoverWorkEditions')) {
      const book = PEQUENO_PRINCIPE_FIXTURE_BOOKS.find(
        (entry) => entry.id === parsed.variables?.bookId,
      );
      return new Response(
        JSON.stringify({
          data: {
            books: book ? [book] : [],
            ptEditions: book?.ptEditions ?? [],
            topEditions: book?.editions ?? [],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (parsed.query?.includes('search(')) {
      return new Response(
        JSON.stringify({
          data: { search: { ids: PEQUENO_PRINCIPE_FIXTURE_BOOKS.map((book) => book.id) } },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({ data: { books: PEQUENO_PRINCIPE_FIXTURE_BOOKS } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  },
});

export function createE2eFakeMetadataClient(): BookMetadataClient {
  return {
    async searchHardcoverWorks(
      query: string,
      _lang: SearchLangFilter,
    ): Promise<RawExternalWorkWithEditions[]> {
      const norm = normalizeSearchText(query);

      if (norm.includes('erro-provedores')) {
        throw new HardcoverUnavailableError('request_failed', 'Falha simulada na Hardcover');
      }
      if (norm.includes('mar ceruleo')) {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite 429 simulado na Hardcover (dispara fallback com aviso)',
        );
      }
      if (norm.includes('quarto de despejo') || norm.includes('carolina maria')) {
        throw new HardcoverUnavailableError(
          'missing_token',
          'Token ausente simulado na Hardcover (dispara fallback Google Books com aviso)',
        );
      }
      if (norm.includes('obra-sem-edicoes')) {
        return [WORK_WITHOUT_EDITIONS];
      }
      if (norm.includes('edicoes-vazias')) {
        return [WORK_ALL_EMPTY_EDITIONS];
      }
      if (norm.includes('edicao-unica')) {
        return [WORK_SINGLE_EN_EDITION];
      }
      if (norm.includes('messias')) {
        return [MESSIAS_WORK_WITH_EDITIONS];
      }
      if (norm.includes('duna') || norm.includes('dune')) {
        return [DUNA_WORK_WITH_EDITIONS];
      }
      if (norm.includes('pequeno principe')) {
        return pequenoPrincipeHardcoverClient.searchHardcoverWorks!(query, _lang);
      }
      if (norm.includes('circe')) {
        return [CIRCE_WORK_WITH_EDITIONS];
      }
      if (norm.includes('cancao de aquiles')) {
        return [AQUILES_WORK_WITH_EDITIONS];
      }
      return [];
    },

    async getHardcoverWorkEditions(
      workId: string,
      _lang: SearchLangFilter,
    ): Promise<RawExternalWorkWithEditions | null> {
      if (workId === 'hc-work-rate-limit') {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite 429 simulado na Hardcover para Edições',
        );
      }
      if (workId === DUNA_WORK_WITH_EDITIONS.workId) {
        return DUNA_WORK_WITH_EDITIONS;
      }
      if (workId === MESSIAS_WORK_WITH_EDITIONS.workId) {
        return MESSIAS_WORK_WITH_EDITIONS;
      }
      if (workId === WORK_WITHOUT_EDITIONS.workId) {
        return WORK_WITHOUT_EDITIONS;
      }
      if (workId === WORK_ALL_EMPTY_EDITIONS.workId) {
        return WORK_ALL_EMPTY_EDITIONS;
      }
      if (workId === WORK_SINGLE_EN_EDITION.workId) {
        return WORK_SINGLE_EN_EDITION;
      }
      if (workId === '115005' || workId === '3196285') {
        return pequenoPrincipeHardcoverClient.getHardcoverWorkEditions!(workId, _lang);
      }
      if (workId === CIRCE_WORK_WITH_EDITIONS.workId) {
        return CIRCE_WORK_WITH_EDITIONS;
      }
      if (workId === AQUILES_WORK_WITH_EDITIONS.workId) {
        return AQUILES_WORK_WITH_EDITIONS;
      }
      return null;
    },

    async searchHardcover(query: string, lang: SearchLangFilter): Promise<RawExternalBook[]> {
      const norm = normalizeSearchText(query);

      if (norm.includes('erro-provedores')) {
        throw new HardcoverUnavailableError('request_failed', 'Falha simulada na Hardcover');
      }
      if (norm.includes('mar ceruleo')) {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite 429 simulado na Hardcover (dispara fallback com aviso)',
        );
      }
      if (norm.includes('quarto de despejo') || norm.includes('carolina maria')) {
        throw new HardcoverUnavailableError(
          'missing_token',
          'Token ausente simulado na Hardcover (dispara fallback Google Books com aviso)',
        );
      }
      if (norm.includes('duna') || norm.includes('dune')) {
        return lang === 'all' ? [DUNA_PT, DUNE_EN] : [DUNA_PT];
      }
      return [];
    },

    async searchHardcoverCovers(query: string): Promise<RawExternalBook[]> {
      const norm = normalizeSearchText(query);

      if (norm.includes('erro-provedores')) {
        throw new HardcoverUnavailableError('request_failed', 'Falha simulada na Hardcover');
      }
      if (norm.includes('mar ceruleo')) {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite 429 simulado na Hardcover (dispara fallback com aviso)',
        );
      }
      if (norm.includes('quarto de despejo') || norm.includes('carolina maria')) {
        throw new HardcoverUnavailableError(
          'missing_token',
          'Token ausente simulado na Hardcover (dispara fallback Google Books com aviso)',
        );
      }
      if (norm.includes('duna') || norm.includes('dune')) {
        return [DUNA_PT, DUNE_EN];
      }
      return [];
    },

    async lookupHardcoverWorkByIsbn(
      isbn: string,
      _lang?: SearchLangFilter,
    ): Promise<RawExternalWorkWithEditions | null> {
      if (isbn === '9788576573142') {
        return MESSIAS_WORK_WITH_EDITIONS;
      }
      if (
        isbn === '9788576573135' ||
        isbn === '9786555550001' ||
        isbn === '9780441172719'
      ) {
        return DUNA_WORK_WITH_EDITIONS;
      }
      if (isbn === '9788576579999') {
        // Cadastro brasileiro isolado (sem votos, 1 edição) para testar atalho "Buscar esta Obra por título e Autor"
        return {
          provider: 'hardcover',
          workId: 'hc-work-duna-isolada',
          title: 'Duna',
          authors: ['Frank Herbert'],
          synopsis: null,
          rawCategories: [],
          coverUrl: null,
          externalRating: null,
          externalRatingsCount: 0,
          editionsCount: 1,
          editions: [
            {
              editionId: 'hc-ed-duna-isolada',
              title: 'Duna (Edição Nacional Isolada)',
              subtitle: null,
              isbn: '9788576579999',
              publisher: 'Editora Alternativa',
              publishedYear: 2015,
              totalPages: 600,
              audioSeconds: null,
              language: 'pt',
              languageVariant: 'pt-BR',
              coverUrl: null,
              readingFormat: 'fisico',
              editionFormat: 'Brochura',
              usersCount: 0,
            },
          ],
        };
      }
      if (isbn === '9786555321456') {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite 429 simulado na Hardcover para ISBN',
        );
      }
      return null;
    },

    async lookupHardcoverByIsbn(isbn: string): Promise<RawExternalBook | null> {
      if (isbn === '9788576573135') return DUNA_PT;
      if (isbn === '9786555321456') {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite 429 simulado na Hardcover para ISBN',
        );
      }
      return null;
    },

    async detectHardcoverSeries(
      input: SeriesDetectionQuery,
    ): Promise<RawHardcoverSeriesDetection | null> {
      const normalizedTitle = normalizeSearchText(input.title);

      if (normalizedTitle.includes('serie-rate-limit')) {
        throw new HardcoverUnavailableError(
          'rate_limited',
          'Limite 429 simulado na Hardcover para Séries',
        );
      }

      if (normalizedTitle.includes('duna') || normalizedTitle.includes('dune')) {
        return DUNA_SERIES;
      }

      if (normalizedTitle.includes('mar ceruleo')) {
        return {
          seriesName: 'Mar Cerúleo',
          volumeNumber: 1,
          knownVolumes: [
            {
              title: 'A Casa no Mar Cerúleo',
              authors: ['TJ Klune'],
              volumeNumber: 1,
              isbn: '9786555321456',
              coverUrl: '/icon.svg',
              externalRating: 4.6,
              externalRatingsCount: 3120,
            },
            {
              title: 'Em Algum Lugar Além do Mar',
              authors: ['TJ Klune'],
              volumeNumber: 2,
              isbn: '9786555329999',
              coverUrl: '/icon.svg?cover=alem-do-mar',
              externalRating: 4.5,
              externalRatingsCount: 1850,
              externalProvider: 'hardcover',
              externalWorkId: 'hc-work-rate-limit',
            },
          ],
        };
      }

      return null;
    },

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
      for (const entry of E2E_RECOMMENDATION_CATALOG) {
        if (norm.includes(entry.needle)) {
          return [entry.book];
        }
      }
      return [];
    },

    async lookupGoogleBooksByIsbn(isbn: string): Promise<RawExternalBook | null> {
      if (isbn === '9788576573135') return DUNA_PT;
      if (isbn === '9788508171279') return QUARTO_DE_DESPEJO;
      for (const entry of E2E_RECOMMENDATION_CATALOG) {
        if (entry.book.isbn === isbn) {
          return entry.book;
        }
      }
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
      if (norm.includes('titulo-apenas')) {
        return [OPEN_LIBRARY_TITLE_ONLY];
      }
      return [];
    },

    async lookupOpenLibraryByIsbn(isbn: string): Promise<RawExternalBook | null> {
      if (isbn === '9788535914849') return VIDAS_SECAS_OL;
      if (isbn === '9786555321456') return MAR_CERULEO_OL;
      return null;
    },
  };
}
