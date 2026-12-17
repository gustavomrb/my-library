import { z } from 'zod';
import { BASE_GENRES, type BaseGenre, type Book } from './books.js';
import {
  METADATA_PROVIDERS,
  METADATA_PROVIDER_LABELS,
  formatMetadataProviderLabel,
  normalizeExternalRatingFields,
  optionalExternalRatingSourceSchema,
  resolvePatchedExternalRatingFields,
  type ExternalRatingFields,
  type MetadataProvider,
} from './metadata-providers.js';
import type { DetectedKnownVolume } from './series.js';
import { normalizeSearchText } from './text.js';

export {
  METADATA_PROVIDERS,
  METADATA_PROVIDER_LABELS,
  formatMetadataProviderLabel,
  normalizeExternalRatingFields,
  optionalExternalRatingSourceSchema,
  resolvePatchedExternalRatingFields,
  type ExternalRatingFields,
  type MetadataProvider,
};

export const SEARCH_LANG_FILTERS = ['pt', 'all'] as const;
export type SearchLangFilter = (typeof SEARCH_LANG_FILTERS)[number];

export const bookSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Informe um título, Autor ou ISBN para buscar.')
    .max(200, 'O termo de busca pode ter no máximo 200 caracteres.'),
  lang: z.enum(SEARCH_LANG_FILTERS).default('pt'),
});

export interface ExternalBookSeriesMetadata {
  seriesName: string;
  volumeNumber: number | null;
  knownVolumes: DetectedKnownVolume[];
}

export interface ExternalBookMetadata {
  provider: MetadataProvider;
  providersUsed: MetadataProvider[];
  externalId: string;
  title: string;
  authors: string[];
  isbn: string | null;
  language: string | null;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  synopsis: string | null;
  genres: string[];
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  series?: ExternalBookSeriesMetadata | null;
}

export interface BookSearchResponse {
  query: string;
  lang: SearchLangFilter;
  results: ExternalBookMetadata[];
  providersUsed: MetadataProvider[];
  warning?: string;
}

export interface BookIsbnResponse {
  isbn: string;
  result: ExternalBookMetadata | null;
  providersUsed: MetadataProvider[];
  warning?: string;
}

export function normalizeIsbn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^(?:isbn(?:[-:\s]*(?:10|13))?[-:\s]*)/i, '')
    .replace(/[\s.-]/g, '')
    .toUpperCase();

  if (/^\d{13}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^\d{9}[\dX]$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function looksLikeIsbnQuery(raw: string): boolean {
  return normalizeIsbn(raw) !== null;
}

export function isBrazilianIsbn(isbn: string): boolean {
  const normalized = normalizeIsbn(isbn);
  if (!normalized) return false;
  return normalized.startsWith('97885') || normalized.startsWith('97865');
}

export function formatExternalRating(rating: number): string {
  return rating.toFixed(1).replace('.', ',');
}

export const PORTUGUESE_LANGUAGE_LABEL = 'Português';

const LANGUAGE_MAP: Record<string, string> = {
  pt: PORTUGUESE_LANGUAGE_LABEL,
  'pt-br': PORTUGUESE_LANGUAGE_LABEL,
  'pt-pt': PORTUGUESE_LANGUAGE_LABEL,
  pb: PORTUGUESE_LANGUAGE_LABEL,
  pob: PORTUGUESE_LANGUAGE_LABEL,
  por: PORTUGUESE_LANGUAGE_LABEL,
  portuguese: PORTUGUESE_LANGUAGE_LABEL,
  'portuguese (br)': PORTUGUESE_LANGUAGE_LABEL,
  'portuguese (brazil)': PORTUGUESE_LANGUAGE_LABEL,
  portugues: PORTUGUESE_LANGUAGE_LABEL,
  en: 'Inglês',
  'en-us': 'Inglês',
  'en-gb': 'Inglês',
  eng: 'Inglês',
  english: 'Inglês',
  ingles: 'Inglês',
  es: 'Espanhol',
  spa: 'Espanhol',
  spanish: 'Espanhol',
  espanhol: 'Espanhol',
  fr: 'Francês',
  fra: 'Francês',
  fre: 'Francês',
  french: 'Francês',
  frances: 'Francês',
  de: 'Alemão',
  deu: 'Alemão',
  ger: 'Alemão',
  german: 'Alemão',
  alemao: 'Alemão',
  it: 'Italiano',
  ita: 'Italiano',
  italian: 'Italiano',
  italiano: 'Italiano',
  ja: 'Japonês',
  jpn: 'Japonês',
  japanese: 'Japonês',
  japones: 'Japonês',
  ko: 'Coreano',
  kor: 'Coreano',
  korean: 'Coreano',
  coreano: 'Coreano',
};

export function normalizeLanguageLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const key = normalizeSearchText(trimmed);
  return LANGUAGE_MAP[key] ?? trimmed;
}

const BASE_GENRE_BY_NORMALIZED = new Map<string, BaseGenre>(
  BASE_GENRES.map((genre) => [normalizeSearchText(genre), genre]),
);

interface GenreRule {
  genre: BaseGenre;
  patterns: RegExp[];
}

const SPECIFIC_GENRE_RULES: GenreRule[] = [
  {
    genre: 'Quadrinhos e Mangás',
    patterns: [
      /\b(comics?|graphic novels?|mangas?|quadrinhos?|hq|banda desenhada|cartoons?|superheroes?)\b/,
    ],
  },
  {
    genre: 'Ficção científica',
    patterns: [
      /\b(science fiction|sci-?fi|ficcao cientifica|dystopi\w*|distopi\w*|cyberpunk|space opera|time travel|aliens?|cybernetics|post-apocalyptic)\b/,
    ],
  },
  {
    genre: 'Fantasia',
    patterns: [
      /\b(fantasy|fantasia|magic|magia|wizards?|dragons?|fairy tales?|mythology|mitologia|folklore|folclore|sword and sorcery|urban fantasy|epic fantasy|romantasy)\b/,
    ],
  },
  {
    genre: 'Suspense e Mistério',
    patterns: [
      /\b(thrillers?|suspense|myster(?:y|ies)|misterio|detective|crime|policial|espionage|noir|whodunit|investigacao|murder|assassinato|true crime)\b/,
    ],
  },
  {
    genre: 'Terror',
    patterns: [
      /\b(horror|terror|ghosts?|assombrac\w*|supernatural|sobrenatural|occult|ocultismo|gothic|gotico|vampires?|vampiros?|macabre|macabro|haunted)\b/,
    ],
  },
  {
    genre: 'Romance',
    patterns: [
      /\b(romance|romantic|love stories|historia de amor|chick lit|contemporary romance|historical romance)\b/,
    ],
  },
  {
    genre: 'Clássico',
    patterns: [
      /\b(classics?|classicos?|literatura classica|ancient literature|world classics)\b/,
    ],
  },
  {
    genre: 'Jovem adulto (YA)',
    patterns: [
      /\b(young adult|jovem adulto|teen fiction|teens?|ya fiction|coming of age)\b/,
    ],
  },
  {
    genre: 'Infantojuvenil',
    patterns: [
      /\b(infanto-?juvenil|infantil|juvenile fiction|juvenile nonfiction|children'?s?|middle grade|picture books?|criancas?)\b/,
    ],
  },
  {
    genre: 'Contos e Crônicas',
    patterns: [
      /\b(short stories|contos?|cronicas?|antholog(?:y|ies)|antologias?|essays?|ensaios?)\b/,
    ],
  },
  {
    genre: 'Poesia',
    patterns: [/\b(poetry|poesia|poemas?|poems?|verse|versos?|haiku|sonetos?)\b/],
  },
  {
    genre: 'Biografia e Memórias',
    patterns: [
      /\b(biograph(?:y|ies)|autobiograph(?:y|ies)|biografias?|memoirs?|memorias?|diaries|diarios?|letters|cartas|personal narratives)\b/,
    ],
  },
  {
    genre: 'História',
    patterns: [
      /\b(history|historia|world war|guerra|civilization|civilizacao|antiquity|medieval|modern history|brasil - historia)\b/,
    ],
  },
  {
    genre: 'Autoajuda',
    patterns: [
      /\b(self-?help|auto-?ajuda|personal growth|personal development|desenvolvimento pessoal|motivational|motivacional|habits|habitos|productivity|produtividade|happiness|felicidade|mindfulness)\b/,
    ],
  },
  {
    genre: 'Psicologia',
    patterns: [
      /\b(psychology|psicologia|mental health|saude mental|psychoanalysis|psicanalise|neuroscience|neurociencia|psychotherapy|terapia|emotional intelligence|comportamento humano)\b/,
    ],
  },
  {
    genre: 'Negócios e Finanças',
    patterns: [
      /\b(business|negocios?|economics?|economia|finance|financas?|management|administracao|gestao|leadership|lideranca|entrepreneurship|empreendedorismo|investing|investimentos?|marketing|corporate)\b/,
    ],
  },
  {
    genre: 'Ciência e Sociedade',
    patterns: [
      /\b(social science|sociology|sociologia|philosophy|filosofia|political science|politics|politica|anthropology|antropologia|environment|meio ambiente|nature|natureza|technology|tecnologia|popular science|divulgacao cientifica|ciencia|physics|biology|astronomy|mathematics|society|sociedade)\b/,
    ],
  },
  {
    genre: 'Ficção literária',
    patterns: [
      /\b(literary fiction|literary|ficcao literaria|ficcao brasileira|literatura brasileira|brazilian fiction|brazilian literature|contemporary fiction|historical fiction|ficcao historica|psychological fiction|family saga|saga familiar|drama)\b/,
    ],
  },
];

const NOISE_CATEGORY_PATTERN =
  /\b(protected daisy|accessible book|in library|overdrive|large type|lending library|open library staff picks|new york times|bestseller|award winner|reading level|general)\b/;

export function normalizeExternalGenres(
  rawCategories: readonly string[],
  maxGenres = 5,
): BaseGenre[] {
  const matched = new Set<BaseGenre>();
  let sawGenericFiction = false;

  for (const rawEntry of rawCategories) {
    if (!rawEntry || !rawEntry.trim()) continue;

    const fullNormalized = normalizeSearchText(rawEntry);
    const exactMatch = BASE_GENRE_BY_NORMALIZED.get(fullNormalized);
    if (exactMatch) {
      matched.add(exactMatch);
      continue;
    }

    const segments = rawEntry
      .split(/[\/—–,;]+/)
      .map((part) => normalizeSearchText(part))
      .filter(Boolean);

    const candidatesToInspect = [fullNormalized, ...segments];
    let entryMatchedSpecific = false;

    for (const text of candidatesToInspect) {
      const direct = BASE_GENRE_BY_NORMALIZED.get(text);
      if (direct) {
        matched.add(direct);
        entryMatchedSpecific = true;
      }

      if (NOISE_CATEGORY_PATTERN.test(text) && text.length < 40) {
        continue;
      }

      for (const rule of SPECIFIC_GENRE_RULES) {
        if (rule.patterns.some((pattern) => pattern.test(text))) {
          matched.add(rule.genre);
          entryMatchedSpecific = true;
        }
      }
    }

    if (!entryMatchedSpecific && /\b(fiction|ficcao|novels?|literatura)\b/.test(fullNormalized)) {
      sawGenericFiction = true;
    }
  }

  if (matched.size === 0 && sawGenericFiction) {
    matched.add('Ficção literária');
  }

  // Preserva a ordem canônica da lista base e limita a quantidade para evitar poluição
  return BASE_GENRES.filter((genre) => matched.has(genre)).slice(0, maxGenres);
}

export function findExistingLibraryBook(
  candidate: { title: string; authors?: readonly string[]; isbn?: string | null },
  libraryBooks: readonly Book[],
): Book | null {
  const candidateIsbn = normalizeIsbn(candidate.isbn);
  if (candidateIsbn) {
    const byIsbn = libraryBooks.find((book) => normalizeIsbn(book.isbn) === candidateIsbn);
    if (byIsbn) return byIsbn;
  }

  const candidateTitle = normalizeSearchText(candidate.title);
  if (!candidateTitle) return null;

  const candidateAuthors = (candidate.authors ?? [])
    .map((author) => normalizeSearchText(author))
    .filter(Boolean);

  const titleMatches = libraryBooks.filter(
    (book) => normalizeSearchText(book.title) === candidateTitle,
  );
  if (titleMatches.length === 0) return null;

  if (candidateAuthors.length > 0) {
    const matchingBook = titleMatches.find((book) => {
      if (book.authors.length === 0) return true;
      return book.authors.some((author) => {
        const normalizedAuthor = normalizeSearchText(author);
        return candidateAuthors.some(
          (candAuthor) =>
            normalizedAuthor === candAuthor ||
            normalizedAuthor.includes(candAuthor) ||
            candAuthor.includes(normalizedAuthor),
        );
      });
    });
    return matchingBook ?? null;
  }

  return titleMatches[0] ?? null;
}
