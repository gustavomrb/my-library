import { BASE_GENRES, type BaseGenre, type Book, type BookFormat } from './books.js';
import {
  METADATA_PROVIDERS,
  METADATA_PROVIDER_LABELS,
  formatMetadataProviderLabel,
  normalizeExternalRatingFields,
  resolvePatchedExternalRatingFields,
  type ExternalRatingFields,
  type MetadataProvider,
} from './metadata-providers.js';
import type { BookSynopsisRequest } from './metadata.schemas.js';
import type { DetectedKnownVolume } from './series.js';
import { normalizeSearchText } from './text.js';

export {
  METADATA_PROVIDERS,
  METADATA_PROVIDER_LABELS,
  formatMetadataProviderLabel,
  normalizeExternalRatingFields,
  resolvePatchedExternalRatingFields,
  type BookSynopsisRequest,
  type ExternalRatingFields,
  type MetadataProvider,
};

export const SEARCH_LANG_FILTERS = ['pt', 'all'] as const;
export type SearchLangFilter = (typeof SEARCH_LANG_FILTERS)[number];

export interface ExternalBookSeriesMetadata {
  seriesName: string;
  volumeNumber: number | null;
  knownVolumes: DetectedKnownVolume[];
}

export const LANGUAGE_VARIANTS = ['pt-BR', 'pt-PT'] as const;
export type LanguageVariant = (typeof LANGUAGE_VARIANTS)[number];

export interface ExternalWork {
  provider: MetadataProvider;
  workId: string;
  title: string;
  authors: string[];
  synopsis: string | null;
  genres: string[];
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  editionsCount: number | null;
  defaultPhysicalEditionId?: string | null;
  defaultCoverEditionId?: string | null;
}

export interface ExternalEdition {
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
  coverUrl: string | null;
  readingFormat: BookFormat | null;
  editionFormat: string | null;
  editionInformation?: string | null;
  usersCount: number | null;
  score: number;
  isRecommended: boolean;
  matchesIsbn: boolean;
}

export interface ExternalWorkSearchResult {
  work: ExternalWork;
  recommendedEdition: ExternalEdition;
  providersUsed: MetadataProvider[];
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
  readingFormat?: BookFormat | null;
  series?: ExternalBookSeriesMetadata | null;
}

export interface BookSearchResponse {
  query: string;
  lang: SearchLangFilter;
  results: ExternalWorkSearchResult[];
  providersUsed: MetadataProvider[];
  warning?: string;
}

export interface BookWorkEditionsResponse {
  work: ExternalWork;
  editions: ExternalEdition[];
  effectiveLang: SearchLangFilter;
  providersUsed: MetadataProvider[];
  warning?: string;
}

export function workAndEditionToExternalBook(
  work: ExternalWork,
  edition: ExternalEdition,
  providersUsed: MetadataProvider[] = [work.provider],
  series?: ExternalBookSeriesMetadata | null,
): ExternalBookMetadata {
  return {
    provider: work.provider,
    providersUsed,
    externalId: work.workId,
    title: edition.title || work.title,
    authors: [...work.authors],
    isbn: edition.isbn,
    language: edition.language,
    publisher: edition.publisher,
    publishedYear: edition.publishedYear,
    totalPages: edition.totalPages,
    synopsis: work.synopsis,
    genres: [...work.genres],
    coverUrl: edition.coverUrl,
    externalRating: work.externalRating,
    externalRatingsCount: work.externalRatingsCount,
    externalRatingSource: work.externalRatingSource,
    readingFormat: edition.readingFormat,
    ...(series !== undefined ? { series } : {}),
  };
}

export interface BookIsbnResponse {
  isbn: string;
  work: ExternalWork | null;
  editions: ExternalEdition[];
  matchedEditionId: string | null;
  effectiveLang: SearchLangFilter;
  providersUsed: MetadataProvider[];
  warning?: string;
}

export interface BookSynopsisResponse {
  synopsis: string | null;
  provider: MetadataProvider | null;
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

const PT_SYNOPSIS_STOPWORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'que',
  'com',
  'para',
  'uma',
  'um',
  'por',
  'mais',
  'como',
  'mas',
  'nao',
  'seu',
  'sua',
  'seus',
  'suas',
  'entre',
  'sobre',
  'pelo',
  'pela',
  'historia',
  'livro',
  'vida',
  'mundo',
  'quando',
  'onde',
  'quem',
  'tambem',
  'apos',
  'ate',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'ao',
  'aos',
  'foi',
  'sao',
  'esta',
  'este',
  'essa',
  'esse',
  'num',
  'numa',
  'ser',
  'tem',
  'muito',
  'ainda',
  'depois',
  'antes',
  'sem',
]);

const EN_SYNOPSIS_STOPWORDS = new Set([
  'the',
  'and',
  'of',
  'to',
  'in',
  'is',
  'that',
  'for',
  'with',
  'from',
  'this',
  'his',
  'her',
  'their',
  'which',
  'who',
  'into',
  'about',
  'when',
  'where',
  'what',
  'they',
  'them',
  'have',
  'has',
  'was',
  'were',
  'will',
  'would',
  'book',
  'story',
  'world',
  'life',
  'not',
  'but',
  'are',
  'been',
  'an',
  'by',
  'on',
  'at',
  'as',
  'it',
  'its',
  'he',
  'she',
  'you',
  'your',
  'our',
  'out',
  'one',
  'all',
]);

export function looksLikePortugueseSynopsis(synopsis: string | null | undefined): boolean {
  if (!synopsis) return false;
  const words = normalizeSearchText(synopsis)
    .split(/[^a-z]+/)
    .filter(Boolean);
  let ptHits = 0;
  let enHits = 0;
  for (const word of words) {
    if (PT_SYNOPSIS_STOPWORDS.has(word)) ptHits += 1;
    if (EN_SYNOPSIS_STOPWORDS.has(word)) enHits += 1;
  }
  if (ptHits > enHits) return true;
  if (enHits > ptHits) return false;
  return /[ãõçêôáéíóúà]/i.test(synopsis);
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

const IGNORED_EXTERNAL_GENRE_TAGS = new Set<string>([
  'general',
  'etc',
  'strips',
  'american',
  'spanish',
  'french',
  'german',
  'english',
  'christmas',
  'body',
  'women',
  'friendship',
  'family',
  'african americans',
  'native americans',
]);

const GENERIC_FICTION_TAGS = new Set<string>([
  'fiction',
  'literature',
  'novel',
  'novels',
  'ficcao',
  'literatura',
]);

const GENERIC_NONFICTION_TAGS = new Set<string>([
  'nonfiction',
  'non-fiction',
  'non fiction',
]);

// Camada 1: associação determinística dos principais gêneros da API do Hardcover
const HARDCOVER_GENRE_MAP: Readonly<Record<string, readonly BaseGenre[]>> = {
  // Ficção e Narrativa
  romance: ['Romance'],
  'contemporary romance': ['Romance'],
  'historical romance': ['Romance', 'Ficção histórica'],
  'love stories': ['Romance'],
  'chick lit': ['Romance'],

  fantasy: ['Fantasia'],
  magic: ['Fantasia'],
  folklore: ['Fantasia'],
  'fairy tales': ['Fantasia'],
  'urban fantasy': ['Fantasia'],
  'epic fantasy': ['Fantasia'],
  'high fantasy': ['Fantasia'],
  'dark fantasy': ['Fantasia'],
  romantasy: ['Fantasia', 'Romance'],
  paranormal: ['Fantasia'],
  mythology: ['Fantasia'],
  epic: ['Fantasia'],

  'science fiction': ['Ficção científica'],
  'sci-fi': ['Ficção científica'],
  scifi: ['Ficção científica'],
  dystopian: ['Ficção científica'],
  dystopia: ['Ficção científica'],
  aliens: ['Ficção científica'],
  space: ['Ficção científica'],
  'space opera': ['Ficção científica'],
  cyberpunk: ['Ficção científica'],
  'time travel': ['Ficção científica'],
  'post-apocalyptic': ['Ficção científica'],
  steampunk: ['Ficção científica'],
  'science fiction & fantasy': ['Ficção científica', 'Fantasia'],
  'science fiction and fantasy': ['Ficção científica', 'Fantasia'],
  'sci-fi & fantasy': ['Ficção científica', 'Fantasia'],

  adventure: ['Aventura'],
  'action & adventure': ['Aventura'],
  'action and adventure': ['Aventura'],
  action: ['Aventura'],

  mystery: ['Suspense e Mistério'],
  thriller: ['Suspense e Mistério'],
  suspense: ['Suspense e Mistério'],
  'thriller & suspense': ['Suspense e Mistério'],
  'thriller and suspense': ['Suspense e Mistério'],
  crime: ['Suspense e Mistério'],
  murder: ['Suspense e Mistério'],
  detective: ['Suspense e Mistério'],
  'detective and mystery stories': ['Suspense e Mistério'],
  'mystery & detective': ['Suspense e Mistério'],
  police: ['Suspense e Mistério'],
  espionage: ['Suspense e Mistério'],
  noir: ['Suspense e Mistério'],
  whodunit: ['Suspense e Mistério'],

  horror: ['Terror'],
  gothic: ['Terror'],
  ghosts: ['Terror'],
  vampires: ['Terror'],
  supernatural: ['Terror'],
  occult: ['Terror'],
  macabre: ['Terror'],

  'historical fiction': ['Ficção histórica'],
  historical: ['Ficção histórica'],

  'literary fiction': ['Ficção literária'],
  'literature & fiction': ['Ficção literária'],
  contemporary: ['Ficção literária'],
  'contemporary fiction': ['Ficção literária'],
  drama: ['Ficção literária'],
  'family saga': ['Ficção literária'],
  'psychological fiction': ['Ficção literária'],

  classics: ['Clássico'],
  classic: ['Clássico'],

  humor: ['Humor'],
  humour: ['Humor'],
  comedy: ['Humor'],
  satire: ['Humor'],

  'young adult': ['Jovem adulto (YA)'],
  'young adult fiction': ['Jovem adulto (YA)'],
  'young adult nonfiction': ['Jovem adulto (YA)'],
  teen: ['Jovem adulto (YA)'],
  teens: ['Jovem adulto (YA)'],
  'teen fiction': ['Jovem adulto (YA)'],
  ya: ['Jovem adulto (YA)'],
  'coming of age': ['Jovem adulto (YA)'],

  'juvenile fiction': ['Infanto Juvenil'],
  'juvenile nonfiction': ['Infanto Juvenil'],
  children: ['Infanto Juvenil'],
  childrens: ['Infanto Juvenil'],
  "children's": ['Infanto Juvenil'],
  "children's stories": ['Infanto Juvenil'],
  'childrens stories': ['Infanto Juvenil'],
  'middle grade': ['Infanto Juvenil'],
  'picture book': ['Infanto Juvenil'],
  'picture books': ['Infanto Juvenil'],
  infantojuvenil: ['Infanto Juvenil'],
  'infanto-juvenil': ['Infanto Juvenil'],

  lgbtq: ['LGBTQ+'],
  'lgbtq+': ['LGBTQ+'],
  lgbt: ['LGBTQ+'],
  queer: ['LGBTQ+'],

  'short stories': ['Contos e Crônicas'],
  'literary collections': ['Contos e Crônicas'],
  anthology: ['Contos e Crônicas'],
  anthologies: ['Contos e Crônicas'],
  essays: ['Contos e Crônicas'],

  poetry: ['Poesia'],
  poems: ['Poesia'],

  comics: ['Quadrinhos e Mangás'],
  'comics & graphic novels': ['Quadrinhos e Mangás'],
  'comics and graphic novels': ['Quadrinhos e Mangás'],
  'graphic novels': ['Quadrinhos e Mangás'],
  'graphic novel': ['Quadrinhos e Mangás'],
  manga: ['Quadrinhos e Mangás'],
  superheroes: ['Quadrinhos e Mangás'],

  // Não-ficção
  biography: ['Biografia e Memórias'],
  'biography & autobiography': ['Biografia e Memórias'],
  'biography and autobiography': ['Biografia e Memórias'],
  autobiography: ['Biografia e Memórias'],
  memoir: ['Biografia e Memórias'],
  memoirs: ['Biografia e Memórias'],

  history: ['História'],
  war: ['História'],
  military: ['História'],
  'world war': ['História'],
  'ancient history': ['História'],
  'modern history': ['História'],

  'true crime': ['True Crime'],

  science: ['Ciência'],
  mathematics: ['Ciência'],
  nature: ['Ciência'],
  physics: ['Ciência'],
  biology: ['Ciência'],
  astronomy: ['Ciência'],
  chemistry: ['Ciência'],
  medical: ['Ciência'],
  medicine: ['Ciência'],
  'popular science': ['Ciência'],
  environment: ['Ciência'],

  philosophy: ['Filosofia'],
  ethics: ['Filosofia'],

  politics: ['Política e Sociedade'],
  'political science': ['Política e Sociedade'],
  'social science': ['Política e Sociedade'],
  sociology: ['Política e Sociedade'],
  anthropology: ['Política e Sociedade'],
  'current affairs': ['Política e Sociedade'],
  society: ['Política e Sociedade'],

  psychology: ['Psicologia'],
  'mental health': ['Psicologia'],
  psychoanalysis: ['Psicologia'],
  neuroscience: ['Psicologia'],
  psychotherapy: ['Psicologia'],

  'self-help': ['Autoajuda'],
  'self help': ['Autoajuda'],
  'personal growth': ['Autoajuda'],
  'personal development': ['Autoajuda'],
  productivity: ['Autoajuda'],
  mindfulness: ['Autoajuda'],
  'health & fitness': ['Autoajuda'],
  'family & relationships': ['Autoajuda'],

  business: ['Negócios e Finanças'],
  'business & economics': ['Negócios e Finanças'],
  'business and economics': ['Negócios e Finanças'],
  economics: ['Negócios e Finanças'],
  finance: ['Negócios e Finanças'],
  investing: ['Negócios e Finanças'],
  entrepreneurship: ['Negócios e Finanças'],
  leadership: ['Negócios e Finanças'],
  management: ['Negócios e Finanças'],
  marketing: ['Negócios e Finanças'],

  computers: ['Tecnologia'],
  programming: ['Tecnologia'],
  technology: ['Tecnologia'],
  'technology & engineering': ['Tecnologia'],
  'technology and engineering': ['Tecnologia'],
  software: ['Tecnologia'],
  'computer science': ['Tecnologia'],
  'artificial intelligence': ['Tecnologia'],
  engineering: ['Tecnologia'],

  religion: ['Religião e Espiritualidade'],
  spirituality: ['Religião e Espiritualidade'],
  'mind & spirit': ['Religião e Espiritualidade'],
  'body, mind & spirit': ['Religião e Espiritualidade'],
  theology: ['Religião e Espiritualidade'],

  art: ['Artes e Cultura'],
  arts: ['Artes e Cultura'],
  'performing arts': ['Artes e Cultura'],
  music: ['Artes e Cultura'],
  architecture: ['Artes e Cultura'],
  design: ['Artes e Cultura'],
  photography: ['Artes e Cultura'],
  film: ['Artes e Cultura'],
  cinema: ['Artes e Cultura'],
  theater: ['Artes e Cultura'],
  theatre: ['Artes e Cultura'],
  'literary criticism': ['Artes e Cultura'],
  culture: ['Artes e Cultura'],
};

interface GenreRule {
  genre: BaseGenre;
  patterns: RegExp[];
}

// Camada 2: fallback por regex (tags menos comuns do Hardcover e provedores de fallback)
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
      /\b(science fiction|sci[\s-]?fi|ficcao cientifica|dystopi\w*|distopi\w*|cyberpunk|space opera|time travel|aliens?|cybernetics|post[\s-]apocalyptic|steampunk)\b/,
    ],
  },
  {
    genre: 'Fantasia',
    patterns: [
      /\b(fantasy|fantasia|magic|magia|wizards?|dragons?|fairy tales?|mythology|mitologia|folklore|folclore|sword and sorcery|urban fantasy|epic fantasy|romantasy|paranormal)\b/,
    ],
  },
  {
    genre: 'Aventura',
    patterns: [/\b(adventure|aventura|action and adventure|action & adventure|expedition)\b/],
  },
  {
    genre: 'True Crime',
    patterns: [/\b(true crime|crimes? reais?)\b/],
  },
  {
    genre: 'Suspense e Mistério',
    patterns: [
      /\b(thrillers?|suspense|myster(?:y|ies)|misterio|detective|(?<!true\s)crime|policial|espionage|noir|whodunit|investigacao|murder|assassinato)\b/,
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
    genre: 'Ficção histórica',
    patterns: [/\b(historical fiction|ficcao historica|romance historico)\b/],
  },
  {
    genre: 'Clássico',
    patterns: [
      /\b(classics?|classicos?|literatura classica|ancient literature|world classics)\b/,
    ],
  },
  {
    genre: 'Humor',
    patterns: [/\b(humou?r|comedy|comedia|satire|satira|parody|parodia)\b/],
  },
  {
    genre: 'Jovem adulto (YA)',
    patterns: [
      /\b(young adult|jovem adulto|teen fiction|teens?|ya fiction|coming of age)\b/,
    ],
  },
  {
    genre: 'Infanto Juvenil',
    patterns: [
      /\b(infanto[\s-]?juvenil|infantil|juvenile fiction|juvenile nonfiction|children'?s?|middle grade|picture books?|criancas?)\b/,
    ],
  },
  {
    genre: 'LGBTQ+',
    patterns: [/\b(lgbtq?\+?|queer|lesbian|gay fiction|transgender)\b/],
  },
  {
    genre: 'Contos e Crônicas',
    patterns: [
      /\b(short stories|contos?|cronicas?|antholog(?:y|ies)|antologias?|essays?|ensaios?|literary collections?)\b/,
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
      /\b(history|historia(?!\s+de\s+amor)|world war|guerra|military|civilization|civilizacao|antiquity|medieval|modern history|brasil - historia)\b/,
    ],
  },
  {
    genre: 'Ciência',
    patterns: [
      /\b((?<!social\s|political\s|computer\s|data\s)science(?!\s+fiction)|ciencia|popular science|divulgacao cientifica|physics|fisica|biology|biologia|astronomy|astronomia|mathematics|matematica|chemistry|quimica|nature|natureza|environment|meio ambiente|medicine|medicina)\b/,
    ],
  },
  {
    genre: 'Filosofia',
    patterns: [/\b(philosophy|filosofia|ethics|etica|stoicism|estoicismo|existentialism)\b/],
  },
  {
    genre: 'Política e Sociedade',
    patterns: [
      /\b(social science|ciencias? sociais?|sociology|sociologia|political science|politics|politica|anthropology|antropologia|society|sociedade|geopolitics|geopolitica)\b/,
    ],
  },
  {
    genre: 'Psicologia',
    patterns: [
      /\b(psychology|psicologia|mental health|saude mental|psychoanalysis|psicanalise|neuroscience|neurociencia|psychotherapy|terapia|emotional intelligence|comportamento humano)\b/,
    ],
  },
  {
    genre: 'Autoajuda',
    patterns: [
      /\b(self[\s-]?help|auto[\s-]?ajuda|personal growth|personal development|desenvolvimento pessoal|motivational|motivacional|habits|habitos|productivity|produtividade|happiness|felicidade|mindfulness|health & fitness|saude e bem[\s-]estar)\b/,
    ],
  },
  {
    genre: 'Negócios e Finanças',
    patterns: [
      /\b(business|negocios?|economics?|economia|finance|financas?|management|administracao|gestao|leadership|lideranca|entrepreneurship|empreendedorismo|investing|investimentos?|marketing|corporate)\b/,
    ],
  },
  {
    genre: 'Tecnologia',
    patterns: [
      /\b(technology|tecnologia|computers?|computacao|programming|programacao|software|engineering|engenharia|artificial intelligence|inteligencia artificial|data science)\b/,
    ],
  },
  {
    genre: 'Religião e Espiritualidade',
    patterns: [
      /\b(religion|religiao|spirituality|espiritualidade|mind & spirit|theology|teologia|christianity|cristianismo|buddhism|budismo|faith|fe)\b/,
    ],
  },
  {
    genre: 'Artes e Cultura',
    patterns: [
      /\b((?<!language\s|martial\s)arts?|artes?|performing arts|music|musica|architecture|arquitetura|cinema|film|photography|fotografia|theater|theatre|teatro|design|cultura|literary criticism)\b/,
    ],
  },
  {
    genre: 'Ficção literária',
    patterns: [
      /\b(literary fiction|literary|ficcao literaria|ficcao brasileira|literatura brasileira|brazilian fiction|brazilian literature|contemporary fiction|psychological fiction|family saga|saga familiar|drama)\b/,
    ],
  },
];

const NOISE_CATEGORY_PATTERN =
  /\b(protected daisy|accessible book|in library|overdrive|large type|lending library|open library staff picks|new york times|bestseller|award winner|reading level|general)\b/;

type DirectGenreMatchResult =
  | 'ignored'
  | 'generic_fiction'
  | 'generic_nonfiction'
  | 'matched'
  | 'none';

function toGenreLookupKey(normalized: string): string {
  return normalized.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchDirectGenre(
  normalized: string,
  matched: Set<BaseGenre>,
): DirectGenreMatchResult {
  const lookupKey = toGenreLookupKey(normalized);
  if (!lookupKey) return 'ignored';

  if (
    IGNORED_EXTERNAL_GENRE_TAGS.has(normalized) ||
    IGNORED_EXTERNAL_GENRE_TAGS.has(lookupKey)
  ) {
    return 'ignored';
  }

  if (GENERIC_FICTION_TAGS.has(normalized) || GENERIC_FICTION_TAGS.has(lookupKey)) {
    return 'generic_fiction';
  }

  if (GENERIC_NONFICTION_TAGS.has(normalized) || GENERIC_NONFICTION_TAGS.has(lookupKey)) {
    return 'generic_nonfiction';
  }

  const exactMatch =
    BASE_GENRE_BY_NORMALIZED.get(normalized) ?? BASE_GENRE_BY_NORMALIZED.get(lookupKey);
  if (exactMatch) {
    matched.add(exactMatch);
    return 'matched';
  }

  const mappedHardcover = HARDCOVER_GENRE_MAP[normalized] ?? HARDCOVER_GENRE_MAP[lookupKey];
  if (mappedHardcover) {
    for (const genre of mappedHardcover) {
      matched.add(genre);
    }
    return 'matched';
  }

  return 'none';
}

export function normalizeExternalGenres(
  rawCategories: readonly string[],
  maxGenres = 5,
): BaseGenre[] {
  const matched = new Set<BaseGenre>();
  let sawGenericFiction = false;
  let sawGenericNonfiction = false;

  for (const rawEntry of rawCategories) {
    if (!rawEntry || !rawEntry.trim()) continue;

    const fullNormalized = normalizeSearchText(rawEntry);
    const fullResult = matchDirectGenre(fullNormalized, matched);
    if (fullResult === 'ignored' || fullResult === 'matched') {
      continue;
    }
    if (fullResult === 'generic_fiction') {
      sawGenericFiction = true;
      continue;
    }
    if (fullResult === 'generic_nonfiction') {
      sawGenericNonfiction = true;
      continue;
    }

    const segments = rawEntry
      .split(/[\/—–,;]+/)
      .map((part) => normalizeSearchText(part))
      .filter(Boolean);

    const candidatesToInspect = segments.length > 1 ? [fullNormalized, ...segments] : segments;
    let entryMatchedSpecific = false;

    for (const text of candidatesToInspect) {
      if (text !== fullNormalized) {
        const directResult = matchDirectGenre(text, matched);
        if (directResult === 'ignored') {
          continue;
        }
        if (directResult === 'generic_fiction') {
          sawGenericFiction = true;
          continue;
        }
        if (directResult === 'generic_nonfiction') {
          sawGenericNonfiction = true;
          continue;
        }
        if (directResult === 'matched') {
          entryMatchedSpecific = true;
          continue;
        }
      }

      const regexCandidate = toGenreLookupKey(text);
      if (NOISE_CATEGORY_PATTERN.test(regexCandidate) && regexCandidate.length < 40) {
        continue;
      }

      for (const rule of SPECIFIC_GENRE_RULES) {
        if (rule.patterns.some((pattern) => pattern.test(regexCandidate))) {
          matched.add(rule.genre);
          entryMatchedSpecific = true;
        }
      }
    }

    if (!entryMatchedSpecific) {
      const fullLookup = toGenreLookupKey(fullNormalized);
      if (/\b(non\s?fiction|nao\s?ficcao)\b/.test(fullLookup)) {
        sawGenericNonfiction = true;
      } else if (/\b(fiction|ficcao|novels?|literatura)\b/.test(fullLookup)) {
        sawGenericFiction = true;
      }
    }
  }

  if (matched.size === 0) {
    if (sawGenericNonfiction) {
      matched.add('Não-ficção');
    } else if (sawGenericFiction) {
      matched.add('Ficção literária');
    }
  }

  // Preserva a ordem de relevância vinda do provedor e limita a quantidade para evitar poluição
  return Array.from(matched).slice(0, maxGenres);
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
