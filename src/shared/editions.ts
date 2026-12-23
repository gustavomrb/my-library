import { BOOK_FORMAT_LABELS, type BookFormat } from './books.js';
import {
  normalizeIsbn,
  PORTUGUESE_LANGUAGE_LABEL,
  type ExternalEdition,
  type LanguageVariant,
  type SearchLangFilter,
} from './metadata.js';
import { normalizeSearchText } from './text.js';

export function hasIsbnPrefix(
  isbn: string | null | undefined,
  prefixes13: readonly string[],
  prefixes10: readonly string[],
): boolean {
  const normalized = normalizeIsbn(isbn);
  if (!normalized) return false;
  if (normalized.length === 13) {
    return prefixes13.some((prefix) => normalized.startsWith(prefix));
  }
  if (normalized.length === 10) {
    return prefixes10.some((prefix) => normalized.startsWith(prefix));
  }
  return false;
}

export function hasBrazilianIsbnPrefix(isbn: string | null | undefined): boolean {
  return hasIsbnPrefix(isbn, ['97885', '97865'], ['85', '65']);
}

export function hasPortugalIsbnPrefix(isbn: string | null | undefined): boolean {
  return hasIsbnPrefix(isbn, ['978972', '978989'], ['972', '989']);
}

export interface ReadingFormatInput {
  readingFormatId?: number | null;
  readingFormatLabel?: string | null;
  editionFormat?: string | null;
  editionInformation?: string | null;
  audioSeconds?: number | null;
}

function detectFormatFromText(raw: string | null | undefined): BookFormat | null {
  if (!raw) return null;
  const text = normalizeSearchText(raw);
  if (!text) return null;

  if (
    text.includes('audiobook') ||
    text.includes('audio book') ||
    text.includes('audible') ||
    text.includes('audio cd') ||
    text.includes('audiolivro') ||
    text.includes('listened') ||
    text.includes('mp3 cd') ||
    text.includes('spoken word')
  ) {
    return 'audiobook';
  }

  if (
    text.includes('kindle') ||
    text.includes('ebook') ||
    text.includes('e-book') ||
    text.includes('epub') ||
    text.includes('kobo') ||
    text.includes('nook') ||
    text.includes('digital') ||
    text.includes('pdf')
  ) {
    return 'ebook';
  }

  if (
    text.includes('hardcover') ||
    text.includes('hardback') ||
    text.includes('capa dura') ||
    text.includes('paperback') ||
    text.includes('softcover') ||
    text.includes('brochura') ||
    text.includes('mass market') ||
    text.includes('trade paper') ||
    text.includes('board book') ||
    text.includes('box') ||
    text.includes('fisico') ||
    text.includes('impresso') ||
    text.includes('library binding')
  ) {
    return 'fisico';
  }

  return null;
}

/**
 * Normaliza o Formato de leitura (Físico, E-book ou Audiobook) de uma Edição.
 * Na Hardcover: reading_format_id 1=Read (físico), 2=Listened (audiobook), 3=Both, 4=Ebook.
 */
export function normalizeReadingFormat(input: ReadingFormatInput): BookFormat | null {
  if (input.readingFormatId === 2) return 'audiobook';
  if (input.readingFormatId === 4) return 'ebook';
  if (input.readingFormatId === 1) {
    return (
      detectFormatFromText(input.editionFormat) ??
      detectFormatFromText(input.editionInformation) ??
      'fisico'
    );
  }

  const fromText =
    detectFormatFromText(input.editionFormat) ??
    detectFormatFromText(input.editionInformation) ??
    detectFormatFromText(input.readingFormatLabel);
  if (fromText) return fromText;

  if (typeof input.audioSeconds === 'number' && input.audioSeconds > 0) {
    return 'audiobook';
  }

  return null;
}

const EDITION_FORMAT_TRANSLATIONS: readonly (readonly [RegExp, string])[] = [
  [/mass\s+market\s+paperback/i, 'Edição de bolso'],
  [/trade\s+paperback|paperback|softcover|soft\s+cover/i, 'Brochura'],
  [/hardcover|hardback|hard\s+cover|library\s+binding/i, 'Capa dura'],
  [/board\s+book/i, 'Cartonado'],
  [/boxed?\s+set|box\s+set/i, 'Box'],
  [/kindle|e-?book|epub|kobo|nook/i, 'E-book'],
  [/audiobook|audio\s+book|audible|unabridged\s+audio/i, 'Audiobook'],
  [/audio\s+cd|mp3\s+cd/i, 'Audiobook (CD)'],
  [/pocket/i, 'Edição de bolso'],
];

export function normalizeEditionFormat(
  editionFormat: string | null | undefined,
  readingFormat: BookFormat | null,
): string | null {
  const trimmed = editionFormat?.trim();
  if (trimmed) {
    for (const [pattern, label] of EDITION_FORMAT_TRANSLATIONS) {
      if (pattern.test(trimmed)) {
        return label;
      }
    }
    return trimmed;
  }
  return readingFormat ? BOOK_FORMAT_LABELS[readingFormat] : null;
}

export interface LanguageVariantInput {
  languageCode2?: string | null;
  languageCode3?: string | null;
  languageLabel?: string | null;
  countryCode2?: string | null;
  countryCode3?: string | null;
  countryName?: string | null;
  isbn?: string | null;
}

export function isPortugueseVariantInput(input: LanguageVariantInput): boolean {
  const code2 = input.languageCode2?.trim().toLowerCase();
  if (code2 === 'pt' || code2 === 'pb' || code2 === 'pt-br' || code2 === 'pt-pt') {
    return true;
  }
  const code3 = input.languageCode3?.trim().toLowerCase();
  if (code3 === 'por' || code3 === 'pob') {
    return true;
  }
  const label = normalizeSearchText(input.languageLabel ?? '');
  return label.startsWith('portug');
}

export function detectLanguageVariant(input: LanguageVariantInput): LanguageVariant | null {
  if (!isPortugueseVariantInput(input)) return null;

  const code2 = input.languageCode2?.trim().toLowerCase();
  const code3 = input.languageCode3?.trim().toLowerCase();
  const label = normalizeSearchText(input.languageLabel ?? '');

  if (
    code2 === 'pb' ||
    code2 === 'pt-br' ||
    code3 === 'pob' ||
    (label.includes('portug') &&
      (label.includes('br') || label.includes('brasil') || label.includes('brazil')))
  ) {
    return 'pt-BR';
  }

  if (code2 === 'pt-pt' || (label.includes('portug') && label.includes('portugal'))) {
    return 'pt-PT';
  }

  if (hasBrazilianIsbnPrefix(input.isbn)) return 'pt-BR';

  const countryCode2 = input.countryCode2?.trim().toLowerCase();
  const countryCode3 = input.countryCode3?.trim().toLowerCase();
  const countryName = normalizeSearchText(input.countryName ?? '');

  if (
    countryCode2 === 'br' ||
    countryCode3 === 'bra' ||
    countryName === 'brazil' ||
    countryName === 'brasil'
  ) {
    return 'pt-BR';
  }

  if (hasPortugalIsbnPrefix(input.isbn)) return 'pt-PT';

  if (countryCode2 === 'pt' || countryCode3 === 'prt' || countryName === 'portugal') {
    return 'pt-PT';
  }

  return null;
}

export function formatEditionLanguageDisplay(
  edition: Pick<ExternalEdition, 'language' | 'languageVariant'>,
): string | null {
  if (!edition.language) return null;
  if (edition.language === PORTUGUESE_LANGUAGE_LABEL) {
    if (edition.languageVariant === 'pt-BR') return 'Português (BR)';
    if (edition.languageVariant === 'pt-PT') return 'Português (PT)';
  }
  return edition.language;
}

export function formatAudioDuration(audioSeconds: number | null | undefined): string | null {
  if (typeof audioSeconds !== 'number' || !Number.isFinite(audioSeconds) || audioSeconds <= 0) {
    return null;
  }
  const totalMinutes = Math.max(1, Math.round(audioSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}min`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}min`;
}

export function isEditionEmpty(
  edition: Pick<ExternalEdition, 'coverUrl' | 'isbn' | 'publisher'>,
): boolean {
  const hasCover = Boolean(edition.coverUrl?.trim());
  const hasIsbn = Boolean(normalizeIsbn(edition.isbn));
  const hasPublisher = Boolean(edition.publisher?.trim());
  return !hasCover && !hasIsbn && !hasPublisher;
}

export interface ScoreEditionOptions {
  lang: SearchLangFilter;
  defaultPhysicalEditionId?: string | null;
  defaultCoverEditionId?: string | null;
  countryCode2?: string | null;
  countryCode3?: string | null;
  countryName?: string | null;
}

export function computeEditionCompleteness(
  edition: Pick<
    ExternalEdition,
    'editionId' | 'coverUrl' | 'isbn' | 'publisher' | 'totalPages' | 'audioSeconds' | 'publishedYear'
  >,
  options?: Pick<ScoreEditionOptions, 'defaultPhysicalEditionId' | 'defaultCoverEditionId'>,
): number {
  let score = 0;
  if (edition.coverUrl?.trim()) score += 4;
  if (normalizeIsbn(edition.isbn)) score += 3;
  if (edition.publisher?.trim()) score += 2;
  if (
    (edition.totalPages !== null && edition.totalPages > 0) ||
    (edition.audioSeconds !== null && edition.audioSeconds > 0)
  ) {
    score += 1;
  }
  if (edition.publishedYear !== null) score += 1;
  if (
    options &&
    ((options.defaultPhysicalEditionId && edition.editionId === options.defaultPhysicalEditionId) ||
      (options.defaultCoverEditionId && edition.editionId === options.defaultCoverEditionId))
  ) {
    score += 2;
  }
  return score;
}

function getReadingFormatPreference(format: BookFormat | null): number {
  if (format === 'fisico') return 3;
  if (format === 'ebook') return 1;
  return 0;
}

function getUsersCountBonus(usersCount: number | null): number {
  if (typeof usersCount !== 'number' || !Number.isFinite(usersCount) || usersCount <= 0) {
    return 0;
  }
  return Math.min(5, Math.log10(usersCount + 1) * 1.5);
}

export function scoreEdition(
  edition: Pick<
    ExternalEdition,
    | 'editionId'
    | 'coverUrl'
    | 'isbn'
    | 'publisher'
    | 'totalPages'
    | 'audioSeconds'
    | 'publishedYear'
    | 'readingFormat'
    | 'usersCount'
    | 'languageVariant'
  >,
  options: ScoreEditionOptions,
): number {
  let score = computeEditionCompleteness(edition, options);
  score += getReadingFormatPreference(edition.readingFormat);
  score += getUsersCountBonus(edition.usersCount);

  if (options.lang === 'pt') {
    const brIsbn = hasBrazilianIsbnPrefix(edition.isbn);
    const ptIsbn = hasPortugalIsbnPrefix(edition.isbn);
    const countryCode2 = options.countryCode2?.trim().toLowerCase();
    const countryCode3 = options.countryCode3?.trim().toLowerCase();
    const countryName = normalizeSearchText(options.countryName ?? '');
    const isBrCountry =
      countryCode2 === 'br' ||
      countryCode3 === 'bra' ||
      countryName === 'brazil' ||
      countryName === 'brasil';
    const isPtCountry =
      countryCode2 === 'pt' || countryCode3 === 'prt' || countryName === 'portugal';

    if (brIsbn) score += 20;
    else if (ptIsbn) score -= 15;

    if (edition.languageVariant === 'pt-BR') score += 8;
    if (isBrCountry || (!options.countryCode2 && edition.languageVariant === 'pt-BR')) {
      score += 6;
    } else if (
      !brIsbn &&
      (isPtCountry || (!options.countryCode2 && edition.languageVariant === 'pt-PT'))
    ) {
      score -= 6;
    }
  }

  return Math.round(score * 1000) / 1000;
}

export interface SelectAndRankEditionsOptions {
  lang: SearchLangFilter;
  matchIsbn?: string | null;
  defaultPhysicalEditionId?: string | null;
  defaultCoverEditionId?: string | null;
}

export interface SelectAndRankEditionsResult {
  editions: ExternalEdition[];
  effectiveLang: SearchLangFilter;
  fellBackToAll: boolean;
  hasOtherLanguages: boolean;
  allEditionsEmpty: boolean;
}

export function deduplicateEditions(editions: readonly ExternalEdition[]): ExternalEdition[] {
  const seen = new Set<string>();
  const output: ExternalEdition[] = [];
  for (const edition of editions) {
    if (seen.has(edition.editionId)) continue;
    seen.add(edition.editionId);
    output.push(edition);
  }
  return output;
}

export function selectAndRankEditions(
  rawEditions: readonly ExternalEdition[],
  options: SelectAndRankEditionsOptions,
): SelectAndRankEditionsResult {
  const deduped = deduplicateEditions(rawEditions);
  if (deduped.length === 0) {
    return {
      editions: [],
      effectiveLang: options.lang,
      fellBackToAll: false,
      hasOtherLanguages: false,
      allEditionsEmpty: false,
    };
  }

  const normalizedMatchIsbn = normalizeIsbn(options.matchIsbn);
  const ptEditions = deduped.filter((edition) => edition.language === PORTUGUESE_LANGUAGE_LABEL);
  const hasOtherLanguages = deduped.some(
    (edition) => edition.language !== PORTUGUESE_LANGUAGE_LABEL,
  );
  const matchIsNonPt =
    normalizedMatchIsbn !== null &&
    deduped.some(
      (edition) =>
        normalizeIsbn(edition.isbn) === normalizedMatchIsbn &&
        edition.language !== PORTUGUESE_LANGUAGE_LABEL,
    );

  let effectiveLang: SearchLangFilter = options.lang;
  let fellBackToAll = false;
  if (options.lang === 'pt' && (ptEditions.length === 0 || matchIsNonPt)) {
    effectiveLang = 'all';
    fellBackToAll = true;
  }

  const langFiltered = effectiveLang === 'pt' ? ptEditions : deduped;
  const nonEmpty = langFiltered.filter((edition) => !isEditionEmpty(edition));
  const allEditionsEmpty = nonEmpty.length === 0;
  const visible = allEditionsEmpty ? langFiltered : nonEmpty;

  const scored = visible.map((edition) => ({
    edition,
    score: scoreEdition(edition, {
      lang: effectiveLang,
      defaultPhysicalEditionId: options.defaultPhysicalEditionId,
      defaultCoverEditionId: options.defaultCoverEditionId,
    }),
    completeness: computeEditionCompleteness(edition, options),
    usersCount: edition.usersCount ?? 0,
    publishedYear: edition.publishedYear ?? 0,
    matchesIsbn:
      normalizedMatchIsbn !== null && normalizeIsbn(edition.isbn) === normalizedMatchIsbn,
  }));

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.usersCount !== a.usersCount) return b.usersCount - a.usersCount;
    if (b.completeness !== a.completeness) return b.completeness - a.completeness;
    if (b.publishedYear !== a.publishedYear) return b.publishedYear - a.publishedYear;
    return a.edition.editionId.localeCompare(b.edition.editionId);
  });

  const recommendedId = scored[0]?.edition.editionId ?? null;

  const ranked = scored.map(
    (entry): ExternalEdition => ({
      ...entry.edition,
      score: entry.score,
      matchesIsbn: entry.matchesIsbn,
      isRecommended: entry.edition.editionId === recommendedId,
    }),
  );

  // Fixa matchesIsbn em 1º lugar sem mover o selo isRecommended da edição de maior score
  if (normalizedMatchIsbn !== null) {
    const matchedIndex = ranked.findIndex((edition) => edition.matchesIsbn);
    if (matchedIndex > 0) {
      const [matched] = ranked.splice(matchedIndex, 1);
      if (matched) {
        ranked.unshift(matched);
      }
    }
  }

  return {
    editions: ranked,
    effectiveLang,
    fellBackToAll,
    hasOtherLanguages,
    allEditionsEmpty,
  };
}
