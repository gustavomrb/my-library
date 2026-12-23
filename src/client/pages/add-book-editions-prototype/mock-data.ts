// THROWAWAY PROTOTYPE DATA — Issue #43
// Three variants of the Edition Selector step in AddBookPage, switchable via `?variant=`, on `/adicionar`.

import type { Book, BookFormat } from '@shared/books';
import type { MetadataProvider, SearchLangFilter } from '@shared/metadata';

export type EditionBadgeKind = 'isbn_match' | 'recommended' | null;

export interface PrototypeEdition {
  id: string;
  title: string;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  audioDurationLabel: string | null;
  /** Visual label shown in the Edition card (e.g. "Português (BR)", "Português (PT)", "Inglês") */
  displayLanguage: string;
  /** Normalized language saved on Livro ("Português" for both BR and PT) */
  savedLanguage: string;
  /** Whether this edition belongs to the "Português" filter */
  isPortuguese: boolean;
  isbn: string | null;
  bindingLabel: string | null;
  readingFormat: BookFormat | null;
  readersCount: number | null;
  coverUrl: string | null;
  badge: EditionBadgeKind;
  score: number;
  provider?: MetadataProvider;
}

export interface PrototypeWork {
  id: string;
  title: string;
  authors: string[];
  externalRating: number | null;
  externalRatingsCount: number | null;
  provider: MetadataProvider;
  /** Used for the mock "Busca" step */
  editionsCountLabel: string;
  editions: PrototypeEdition[];
}

export type PrototypeScenarioId = 'text' | 'isbn' | 'scanner_dup' | 'sparse_fallback';

export interface PrototypeScenario {
  id: PrototypeScenarioId;
  label: string;
  shortDesc: string;
  entryMode: 'text' | 'isbn' | 'scanner';
  initialQuery: string;
  initialLang: SearchLangFilter;
  /** Shown when the work has no PT editions or ISBN is foreign */
  autoFallbackLangNotice: string | null;
  /** Original ISBN when entering via ISBN search or scanner */
  sourceIsbn: string | null;
  /** Highlights the footer shortcut "Buscar esta Obra por título e Autor" */
  highlightSearchByTitleAuthor: boolean;
  duplicateBook: Book | null;
  work: PrototypeWork;
  /** Alternative works shown when clicking "Voltar para busca" or "Buscar esta Obra por título e Autor" */
  searchResults: PrototypeWork[];
}

function makeMockCoverSvg(
  bgTop: string,
  bgBottom: string,
  accent: string,
  title: string,
  subtitle: string,
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360" viewBox="0 0 240 360">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgTop}"/>
        <stop offset="100%" stop-color="${bgBottom}"/>
      </linearGradient>
    </defs>
    <rect width="240" height="360" fill="url(#g)"/>
    <rect x="18" y="18" width="204" height="324" rx="8" fill="none" stroke="${accent}" stroke-opacity="0.38" stroke-width="2"/>
    <circle cx="120" cy="110" r="34" fill="${accent}" fill-opacity="0.22"/>
    <text x="120" y="215" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="700" fill="#FFFFFF">${esc(title)}</text>
    <text x="120" y="244" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#FFFFFF" fill-opacity="0.82">${esc(subtitle)}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const QUARTA_ASA_EDITIONS: PrototypeEdition[] = [
  {
    id: 'qa-planeta-hc',
    title: 'Quarta Asa',
    publisher: 'Planeta Minotauro',
    publishedYear: 2024,
    totalPages: 544,
    audioDurationLabel: null,
    displayLanguage: 'Português (BR)',
    savedLanguage: 'Português',
    isPortuguese: true,
    isbn: '9786555359985',
    bindingLabel: 'Capa dura',
    readingFormat: 'fisico',
    readersCount: 14210,
    coverUrl: makeMockCoverSvg('#3B2231', '#7A3049', '#F2C14E', 'Quarta Asa', 'Planeta · Capa dura'),
    badge: 'recommended',
    score: 98,
  },
  {
    id: 'qa-planeta-pb',
    title: 'Quarta Asa (Edição brochura)',
    publisher: 'Planeta Minotauro',
    publishedYear: 2024,
    totalPages: 544,
    audioDurationLabel: null,
    displayLanguage: 'Português (BR)',
    savedLanguage: 'Português',
    isPortuguese: true,
    isbn: '9786555359992',
    bindingLabel: 'Brochura',
    readingFormat: 'fisico',
    readersCount: 6840,
    coverUrl: makeMockCoverSvg('#5A283A', '#9A3D58', '#F6D7DF', 'Quarta Asa', 'Planeta · Brochura'),
    badge: null,
    score: 91,
  },
  {
    id: 'qa-planeta-ebook',
    title: 'Quarta Asa',
    publisher: 'Planeta Minotauro',
    publishedYear: 2024,
    totalPages: 544,
    audioDurationLabel: null,
    displayLanguage: 'Português (BR)',
    savedLanguage: 'Português',
    isPortuguese: true,
    isbn: '9786555359978',
    bindingLabel: 'E-book',
    readingFormat: 'ebook',
    readersCount: 4120,
    coverUrl: makeMockCoverSvg('#2D2A3E', '#5D466E', '#E3C2D0', 'Quarta Asa', 'E-book · Kindle'),
    badge: null,
    score: 84,
  },
  {
    id: 'qa-presenca-pt',
    title: 'Fourth Wing — A Quarta Asa',
    publisher: 'Editorial Presença',
    publishedYear: 2023,
    totalPages: 560,
    audioDurationLabel: null,
    displayLanguage: 'Português (PT)',
    savedLanguage: 'Português',
    isPortuguese: true,
    isbn: '9789722371841',
    bindingLabel: 'Brochura',
    readingFormat: 'fisico',
    readersCount: 1920,
    coverUrl: makeMockCoverSvg('#2E4A43', '#496E62', '#F3D5A5', 'A Quarta Asa', 'Presença · PT'),
    badge: null,
    score: 76,
  },
  {
    id: 'qa-audio-br',
    title: 'Quarta Asa (Audiolivro)',
    publisher: 'Storytel Brasil',
    publishedYear: 2024,
    totalPages: null,
    audioDurationLabel: '18h 42min',
    displayLanguage: 'Português (BR)',
    savedLanguage: 'Português',
    isPortuguese: true,
    isbn: null,
    bindingLabel: 'Audiobook',
    readingFormat: 'audiobook',
    readersCount: 980,
    coverUrl: makeMockCoverSvg('#4A2C3B', '#874D68', '#FFD166', 'Quarta Asa', 'Audiobook · 18h42'),
    badge: null,
    score: 68,
  },
  {
    id: 'qa-redtower-en',
    title: 'Fourth Wing',
    publisher: 'Red Tower Books',
    publishedYear: 2023,
    totalPages: 528,
    audioDurationLabel: null,
    displayLanguage: 'Inglês',
    savedLanguage: 'Inglês',
    isPortuguese: false,
    isbn: '9781649374042',
    bindingLabel: 'Capa dura',
    readingFormat: 'fisico',
    readersCount: 112400,
    coverUrl: makeMockCoverSvg('#261C21', '#5E2F3D', '#E5B25D', 'Fourth Wing', 'Red Tower · EN'),
    badge: null,
    score: 99,
  },
];

const QUARTA_ASA_WORK: PrototypeWork = {
  id: 'work-quarta-asa',
  title: 'Quarta Asa',
  authors: ['Rebecca Yarros'],
  externalRating: 4.5,
  externalRatingsCount: 182430,
  provider: 'hardcover',
  editionsCountLabel: '6 edições disponíveis',
  editions: QUARTA_ASA_EDITIONS,
};

const [
  QA_PLANETA_HC,
  QA_PLANETA_PB,
  QA_PLANETA_EBOOK,
  QA_PRESENCA_PT,
  QA_AUDIO_BR,
  QA_REDTOWER_EN,
] = QUARTA_ASA_EDITIONS as [
  PrototypeEdition,
  PrototypeEdition,
  PrototypeEdition,
  PrototypeEdition,
  PrototypeEdition,
  PrototypeEdition,
];

const QUARTA_ASA_ISBN_WORK: PrototypeWork = {
  ...QUARTA_ASA_WORK,
  editions: [
    {
      ...QA_PLANETA_EBOOK,
      id: 'qa-isbn-match',
      title: 'Quarta Asa (Edição Especial)',
      isbn: '9786555359978',
      bindingLabel: 'E-book',
      readingFormat: 'ebook',
      badge: 'isbn_match',
    },
    QA_PLANETA_HC,
    QA_PLANETA_PB,
    QA_PRESENCA_PT,
    QA_AUDIO_BR,
    QA_REDTOWER_EN,
  ],
};

const TORTO_ARADO_WORK: PrototypeWork = {
  id: 'work-torto-arado',
  title: 'Torto Arado',
  authors: ['Itamar Vieira Junior'],
  externalRating: 4.6,
  externalRatingsCount: 28940,
  provider: 'hardcover',
  editionsCountLabel: '4 edições disponíveis',
  editions: [
    {
      id: 'ta-todavia-pb',
      title: 'Torto Arado',
      publisher: 'Todavia',
      publishedYear: 2019,
      totalPages: 264,
      audioDurationLabel: null,
      displayLanguage: 'Português (BR)',
      savedLanguage: 'Português',
      isPortuguese: true,
      isbn: '9788535914849',
      bindingLabel: 'Brochura',
      readingFormat: 'fisico',
      readersCount: 19450,
      coverUrl: makeMockCoverSvg('#6B3426', '#9D4F36', '#F4D4A7', 'Torto Arado', 'Todavia · Brochura'),
      badge: 'isbn_match',
      score: 97,
    },
    {
      id: 'ta-todavia-hc',
      title: 'Torto Arado — Edição de luxo',
      publisher: 'Todavia',
      publishedYear: 2023,
      totalPages: 288,
      audioDurationLabel: null,
      displayLanguage: 'Português (BR)',
      savedLanguage: 'Português',
      isPortuguese: true,
      isbn: '9786556924410',
      bindingLabel: 'Capa dura',
      readingFormat: 'fisico',
      readersCount: 5120,
      coverUrl: makeMockCoverSvg('#4A231E', '#7E3C2D', '#E6B86A', 'Torto Arado', 'Todavia · Luxo'),
      badge: 'recommended',
      score: 99,
    },
    {
      id: 'ta-leya-pt',
      title: 'Torto Arado',
      publisher: 'LeYa',
      publishedYear: 2019,
      totalPages: 256,
      audioDurationLabel: null,
      displayLanguage: 'Português (PT)',
      savedLanguage: 'Português',
      isPortuguese: true,
      isbn: '9789896606626',
      bindingLabel: 'Brochura',
      readingFormat: 'fisico',
      readersCount: 2180,
      coverUrl: makeMockCoverSvg('#39483F', '#5E7264', '#E5D1B3', 'Torto Arado', 'LeYa · PT'),
      badge: null,
      score: 79,
    },
    {
      id: 'ta-audio-br',
      title: 'Torto Arado',
      publisher: 'Todavia / Audible',
      publishedYear: 2021,
      totalPages: null,
      audioDurationLabel: '8h 35min',
      displayLanguage: 'Português (BR)',
      savedLanguage: 'Português',
      isPortuguese: true,
      isbn: null,
      bindingLabel: 'Audiobook',
      readingFormat: 'audiobook',
      readersCount: 1340,
      coverUrl: makeMockCoverSvg('#523542', '#7E5063', '#F5C478', 'Torto Arado', 'Audiobook · 8h35'),
      badge: null,
      score: 70,
    },
  ],
};

const SPARSE_FALLBACK_WORK: PrototypeWork = {
  id: 'work-sparse-fallback',
  title: 'A Biblioteca da Meia-Noite',
  authors: ['Matt Haig'],
  externalRating: null,
  externalRatingsCount: null,
  provider: 'google_books',
  editionsCountLabel: '1 edição encontrada',
  editions: [
    {
      id: 'bmn-gb-1',
      title: 'A Biblioteca da Meia-Noite',
      publisher: 'Bertrand Brasil',
      publishedYear: 2021,
      totalPages: 308,
      audioDurationLabel: null,
      displayLanguage: 'Português (BR)',
      savedLanguage: 'Português',
      isPortuguese: true,
      isbn: '9786558380542',
      bindingLabel: 'Brochura',
      readingFormat: 'fisico',
      readersCount: null,
      coverUrl: null,
      badge: 'isbn_match',
      score: 72,
      provider: 'google_books',
    },
  ],
};

const MOCK_DUPLICATE_BOOK: Book = {
  id: 'mock-book-torto-arado',
  title: 'Torto Arado',
  authors: ['Itamar Vieira Junior'],
  isbn: '9788535914849',
  language: 'Português',
  publisher: 'Todavia',
  publishedYear: 2019,
  totalPages: 264,
  synopsis: null,
  formats: ['fisico'],
  genres: ['Ficção Brasileira'],
  seriesId: null,
  seriesVolume: null,
  coverUrl: null,
  coverSource: 'typographic',
  externalRating: 4.6,
  externalRatingsCount: 28940,
  externalRatingSource: 'hardcover',
  ownershipStatus: 'no_acervo',
  readingStatus: 'lido',
  currentPage: 264,
  progressPercent: 100,
  startedAt: null,
  finishedAt: null,
  ratingHalfStars: 10,
  impressionText: null,
  isFavorite: true,
  abandonmentReason: null,
  abandonmentNote: null,
  createdAt: '2026-01-10T00:00:00.000Z',
  updatedAt: '2026-01-10T00:00:00.000Z',
};

export const PROTOTYPE_SCENARIOS: Record<PrototypeScenarioId, PrototypeScenario> = {
  text: {
    id: 'text',
    label: 'Busca por texto',
    shortDesc: '6 edições (BR, PT, E-book, Audiobook, EN)',
    entryMode: 'text',
    initialQuery: 'Quarta Asa',
    initialLang: 'pt',
    autoFallbackLangNotice: null,
    sourceIsbn: null,
    highlightSearchByTitleAuthor: false,
    duplicateBook: null,
    work: QUARTA_ASA_WORK,
    searchResults: [QUARTA_ASA_WORK, TORTO_ARADO_WORK],
  },
  isbn: {
    id: 'isbn',
    label: 'ISBN digitado',
    shortDesc: 'ISBN corresponde a E-book, Capa dura é Recomendada',
    entryMode: 'isbn',
    initialQuery: '9786555359978',
    initialLang: 'pt',
    autoFallbackLangNotice: null,
    sourceIsbn: '9786555359978',
    highlightSearchByTitleAuthor: false,
    duplicateBook: null,
    work: QUARTA_ASA_ISBN_WORK,
    searchResults: [QUARTA_ASA_WORK, TORTO_ARADO_WORK],
  },
  scanner_dup: {
    id: 'scanner_dup',
    label: 'Scanner + Duplicata',
    shortDesc: 'Já na Biblioteca + Escanear outro código',
    entryMode: 'scanner',
    initialQuery: '9788535914849',
    initialLang: 'pt',
    autoFallbackLangNotice: null,
    sourceIsbn: '9788535914849',
    highlightSearchByTitleAuthor: false,
    duplicateBook: MOCK_DUPLICATE_BOOK,
    work: TORTO_ARADO_WORK,
    searchResults: [TORTO_ARADO_WORK, QUARTA_ASA_WORK],
  },
  sparse_fallback: {
    id: 'sparse_fallback',
    label: 'Fallback (1 edição)',
    shortDesc: 'Google Books · atalho de busca destacado',
    entryMode: 'isbn',
    initialQuery: '9786558380542',
    initialLang: 'pt',
    autoFallbackLangNotice: null,
    sourceIsbn: '9786558380542',
    highlightSearchByTitleAuthor: true,
    duplicateBook: null,
    work: SPARSE_FALLBACK_WORK,
    searchResults: [QUARTA_ASA_WORK, TORTO_ARADO_WORK],
  },
};

export interface VariantSharedProps {
  scenario: PrototypeScenario;
  work: PrototypeWork;
  visibleEditions: PrototypeEdition[];
  lang: SearchLangFilter;
  onChangeLang: (next: SearchLangFilter) => void;
  preserveSourceIsbn: boolean;
  onTogglePreserveSourceIsbn: (next: boolean) => void;
  onSelectEdition: (edition: PrototypeEdition) => void;
  onBackToSearch: () => void;
  onSearchByTitleAuthor: () => void;
  onScanAnother: () => void;
}

export function formatEditionPrimaryLine(edition: PrototypeEdition): string {
  const parts: string[] = [];
  if (edition.publisher) parts.push(edition.publisher);
  if (edition.publishedYear !== null) parts.push(String(edition.publishedYear));
  if (edition.totalPages !== null) {
    parts.push(`${edition.totalPages} p.`);
  } else if (edition.audioDurationLabel) {
    parts.push(edition.audioDurationLabel);
  }
  if (edition.displayLanguage) parts.push(edition.displayLanguage);
  return parts.join(' · ');
}

export function formatEditionSecondaryParts(edition: PrototypeEdition): string[] {
  const parts: string[] = [];
  if (edition.isbn) parts.push(`ISBN ${edition.isbn}`);
  if (edition.bindingLabel) parts.push(edition.bindingLabel);
  if (edition.readersCount !== null && edition.readersCount > 0) {
    parts.push(`${edition.readersCount.toLocaleString('pt-BR')} leitores`);
  }
  return parts;
}

export function computeEffectiveIsbn(
  edition: PrototypeEdition,
  sourceIsbn: string | null,
  preserveSourceIsbn: boolean,
): { isbn: string | null; preserved: boolean } {
  if (sourceIsbn && preserveSourceIsbn) {
    return { isbn: sourceIsbn, preserved: edition.isbn !== sourceIsbn };
  }
  return { isbn: edition.isbn, preserved: false };
}
