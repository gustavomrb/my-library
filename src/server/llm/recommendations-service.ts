import crypto from 'node:crypto';
import type { BookRow } from '../db/schema/books.js';
import type { DismissedRecommendationRow } from '../db/schema/recommendations.js';
import {
  buildRecommendationKey,
  countBooksWithRecommendationSignal,
  type BecauseYouReadGroup,
  type RecommendationCard,
  type RecommendationsCache,
  type RecommendationsPayload,
} from '../../shared/recommendations.js';
import { normalizeIsbn } from '../../shared/metadata.js';
import { normalizeSearchText } from '../../shared/text.js';
import { resolvePortugueseSynopsis, searchBooksMetadata } from '../metadata/cascade.js';
import type { BookMetadataClient } from '../metadata/types.js';
import type {
  LlmProvider,
  LlmRecommendationCandidate,
  RecommendationAnchorInput,
  RecommendationGenerationInput,
  StructuredBookSignal,
} from './types.js';

const MAX_FOR_YOU_ITEMS = 6;
const MAX_BECAUSE_YOU_READ_SHELVES = 2;
const MAX_BECAUSE_YOU_READ_ITEMS = 4;

export function normalizeLanguageCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const norm = normalizeSearchText(raw);
  if (!norm) return null;
  if (norm === 'pt' || norm.startsWith('pt-') || norm === 'por' || norm.startsWith('portugues')) {
    return 'pt';
  }
  if (norm === 'en' || norm.startsWith('en-') || norm === 'eng' || norm.startsWith('ingles') || norm.startsWith('english')) {
    return 'en';
  }
  if (norm === 'es' || norm.startsWith('es-') || norm === 'spa' || norm.startsWith('espanhol') || norm.startsWith('spanish')) {
    return 'es';
  }
  if (norm === 'fr' || norm.startsWith('fr-') || norm === 'fra' || norm.startsWith('frances') || norm.startsWith('french')) {
    return 'fr';
  }
  if (norm === 'de' || norm.startsWith('de-') || norm === 'deu' || norm.startsWith('alemao') || norm.startsWith('german')) {
    return 'de';
  }
  if (norm === 'it' || norm.startsWith('it-') || norm === 'ita' || norm.startsWith('italiano') || norm.startsWith('italian')) {
    return 'it';
  }
  return norm.slice(0, 12);
}

function toStructuredSignal(
  book: BookRow,
  weight?: 'normal' | 'high',
): StructuredBookSignal {
  // Privacidade estrita: nunca inclui impressionText, abandonmentNote, Anotações, Prateleiras ou média externa.
  return {
    title: book.title,
    authors: [...book.authors],
    genres: [...book.genres],
    language: normalizeLanguageCode(book.language),
    ratingStars: book.ratingHalfStars !== null ? book.ratingHalfStars / 2 : null,
    isFavorite: book.isFavorite,
    readingStatus: book.readingStatus,
    abandonmentReason: book.abandonmentReason,
    ...(weight ? { weight } : {}),
  };
}

function classifyBookTier(
  book: BookRow,
): 'topPositive' | 'positive' | 'neutral' | 'negative' | null {
  // Positivo máximo: Favoritos e 4,5–5,0★ (9–10 meias estrelas)
  if (book.isFavorite || (book.ratingHalfStars !== null && book.ratingHalfStars >= 9)) {
    return 'topPositive';
  }

  // Positivo: 3,5–4,0★ (7–8 meias estrelas) e Lido (ou Lendo) sem estrelas
  if (
    (book.ratingHalfStars !== null && book.ratingHalfStars >= 7 && book.ratingHalfStars <= 8) ||
    ((book.readingStatus === 'lido' || book.readingStatus === 'lendo') &&
      book.ratingHalfStars === null)
  ) {
    return 'positive';
  }

  // Negativo: 0,5–2,0★ (1–4 meias estrelas) e motivos negativos de abandono
  if (book.ratingHalfStars !== null && book.ratingHalfStars <= 4) {
    return 'negative';
  }
  if (
    book.readingStatus === 'abandonado' &&
    (book.abandonmentReason === 'nao_me_prendeu' ||
      book.abandonmentReason === 'escrita_ou_ritmo' ||
      book.abandonmentReason === 'nao_e_meu_estilo' ||
      book.abandonmentReason === 'gatilho_ou_tema_pesado')
  ) {
    return 'negative';
  }

  // Neutro: 2,5–3,0★ (5–6 meias estrelas) e Abandonado com momento_errado, outro ou sem motivo
  if (book.ratingHalfStars !== null && book.ratingHalfStars >= 5 && book.ratingHalfStars <= 6) {
    return 'neutral';
  }
  if (
    book.readingStatus === 'abandonado' &&
    (book.abandonmentReason === null ||
      book.abandonmentReason === 'momento_errado' ||
      book.abandonmentReason === 'outro')
  ) {
    return 'neutral';
  }

  return null;
}

function selectPreferredLanguages(books: readonly BookRow[]): string[] {
  const languages = new Set<string>(['pt']);
  for (const book of books) {
    if (book.readingStatus !== 'lido') continue;
    const code = normalizeLanguageCode(book.language);
    if (code && code !== 'pt') {
      languages.add(code);
    }
  }
  return Array.from(languages);
}

function selectAnchorBooks(
  books: readonly BookRow[],
  previousCache: RecommendationsCache | null,
): RecommendationAnchorInput[] {
  const eligible = books
    .filter((book) => {
      if (book.readingStatus !== 'lido') return false;
      const tier = classifyBookTier(book);
      return tier === 'topPositive' || tier === 'positive';
    })
    .map((book) => ({
      book,
      tier: classifyBookTier(book),
    }));

  if (eligible.length === 0) {
    return [];
  }

  const previousAnchorIds = new Set(
    previousCache?.payload.becauseYouRead.map((shelf) => shelf.anchorBookId) ?? [],
  );

  // Varia âncoras entre gerações: prioriza âncoras ainda não usadas na leva anterior,
  // mantendo preferência por Positivo máximo dentro de cada grupo.
  eligible.sort((a, b) => {
    const aPrev = previousAnchorIds.has(a.book.id) ? 1 : 0;
    const bPrev = previousAnchorIds.has(b.book.id) ? 1 : 0;
    if (aPrev !== bPrev) return aPrev - bPrev;

    const aTierRank = a.tier === 'topPositive' ? 0 : 1;
    const bTierRank = b.tier === 'topPositive' ? 0 : 1;
    if (aTierRank !== bTierRank) return aTierRank - bTierRank;

    const aStars = a.book.ratingHalfStars ?? 0;
    const bStars = b.book.ratingHalfStars ?? 0;
    if (aStars !== bStars) return bStars - aStars;

    return b.book.updatedAt.getTime() - a.book.updatedAt.getTime();
  });

  return eligible.slice(0, MAX_BECAUSE_YOU_READ_SHELVES).map(({ book }) => ({
    bookId: book.id,
    title: book.title,
    authors: [...book.authors],
    genres: [...book.genres],
  }));
}

export function buildRecommendationInput(options: {
  books: readonly BookRow[];
  dismissed: readonly DismissedRecommendationRow[];
  previousCache: RecommendationsCache | null;
}): RecommendationGenerationInput {
  const topPositive: StructuredBookSignal[] = [];
  const positive: StructuredBookSignal[] = [];
  const neutral: StructuredBookSignal[] = [];
  const negative: StructuredBookSignal[] = [];

  for (const book of options.books) {
    const tier = classifyBookTier(book);
    if (!tier) continue;

    if (tier === 'topPositive') {
      topPositive.push(toStructuredSignal(book));
    } else if (tier === 'positive') {
      positive.push(toStructuredSignal(book));
    } else if (tier === 'neutral') {
      neutral.push(toStructuredSignal(book));
    } else if (tier === 'negative') {
      const highWeight =
        book.abandonmentReason === 'nao_e_meu_estilo' ||
        book.abandonmentReason === 'gatilho_ou_tema_pesado';
      negative.push(toStructuredSignal(book, highWeight ? 'high' : 'normal'));
    }
  }

  const excludeTitles = [
    ...options.books.map((book) => ({
      title: book.title,
      authors: [...book.authors],
    })),
    ...options.dismissed.map((item) => ({
      title: item.title,
      authors: [...item.authors],
    })),
  ];

  return {
    preferredLanguages: selectPreferredLanguages(options.books),
    profile: {
      topPositive,
      positive,
      neutral,
      negative,
    },
    anchors: selectAnchorBooks(options.books, options.previousCache),
    excludeTitles,
  };
}

function titlesLookSimilar(expectedTitle: string, candidateTitle: string): boolean {
  const a = normalizeSearchText(expectedTitle);
  const b = normalizeSearchText(candidateTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  return b.startsWith(`${a} `) || a.startsWith(`${b} `);
}

function authorsOverlap(
  expectedAuthors: readonly string[],
  candidateAuthors: readonly string[],
): boolean {
  if (expectedAuthors.length === 0 || candidateAuthors.length === 0) return false;
  const expectedSet = expectedAuthors.map((author) => normalizeSearchText(author)).filter(Boolean);
  return candidateAuthors.some((candidate) => {
    const normCandidate = normalizeSearchText(candidate);
    if (!normCandidate) return false;
    return expectedSet.some(
      (exp) =>
        exp === normCandidate ||
        exp.includes(normCandidate) ||
        normCandidate.includes(exp),
    );
  });
}

interface ExclusionIndex {
  keys: Set<string>;
  isbns: Set<string>;
  libraryPairs: Array<{ title: string; authors: string[] }>;
}

function createExclusionIndex(
  books: readonly BookRow[],
  dismissed: readonly DismissedRecommendationRow[],
): ExclusionIndex {
  const keys = new Set<string>();
  const isbns = new Set<string>();
  const libraryPairs: Array<{ title: string; authors: string[] }> = [];

  for (const book of books) {
    keys.add(buildRecommendationKey(book.title, book.authors));
    const normIsbn = book.isbn ? normalizeIsbn(book.isbn) : null;
    if (normIsbn) isbns.add(normIsbn);
    libraryPairs.push({ title: book.title, authors: book.authors });
  }

  for (const item of dismissed) {
    keys.add(item.normalizedKey);
    keys.add(buildRecommendationKey(item.title, item.authors));
    const normIsbn = item.isbn ? normalizeIsbn(item.isbn) : null;
    if (normIsbn) isbns.add(normIsbn);
    libraryPairs.push({ title: item.title, authors: item.authors });
  }

  return { keys, isbns, libraryPairs };
}

function isExcluded(
  index: ExclusionIndex,
  title: string,
  authors: readonly string[],
  isbn: string | null,
): boolean {
  const key = buildRecommendationKey(title, authors);
  if (index.keys.has(key)) return true;

  const normIsbn = isbn ? normalizeIsbn(isbn) : null;
  if (normIsbn && index.isbns.has(normIsbn)) return true;

  return index.libraryPairs.some(
    (entry) => titlesLookSimilar(entry.title, title) && authorsOverlap(entry.authors, authors),
  );
}

interface CandidateValidationContext {
  metadataClient: BookMetadataClient;
  preferredLanguages: readonly string[];
  allowedLanguageSet: ReadonlySet<string>;
  exclusionIndex: ExclusionIndex;
  seenKeys: Set<string>;
}

function isAllowedLanguage(
  rawLanguage: string | null,
  allowedLanguageSet: ReadonlySet<string>,
): boolean {
  const code = normalizeLanguageCode(rawLanguage);
  return code === null || allowedLanguageSet.has(code);
}

async function validateAndEnrichCandidate(
  ctx: CandidateValidationContext,
  candidate: LlmRecommendationCandidate,
): Promise<RecommendationCard | null> {
  const title = candidate.title.trim();
  const authors = candidate.authors.map((a) => a.trim()).filter(Boolean);
  const reason = candidate.reason.trim();
  if (!title || authors.length === 0 || !reason) {
    return null;
  }

  const candidateKey = buildRecommendationKey(title, authors);
  if (ctx.seenKeys.has(candidateKey) || isExcluded(ctx.exclusionIndex, title, authors, null)) {
    return null;
  }

  const langFilter =
    ctx.preferredLanguages.length === 1 && ctx.preferredLanguages[0] === 'pt' ? 'pt' : 'all';

  try {
    const query = `${title} ${authors[0]}`.trim();
    const searchRes = await searchBooksMetadata(ctx.metadataClient, query, langFilter);
    const matchEntry = searchRes.results.find(
      (result) =>
        titlesLookSimilar(title, result.recommendedEdition.title || result.work.title) &&
        authorsOverlap(authors, result.work.authors) &&
        isAllowedLanguage(result.recommendedEdition.language, ctx.allowedLanguageSet),
    );
    if (!matchEntry) {
      return null;
    }

    const match = {
      title: matchEntry.recommendedEdition.title || matchEntry.work.title,
      authors: matchEntry.work.authors,
      isbn: matchEntry.recommendedEdition.isbn,
      language: matchEntry.recommendedEdition.language,
      publisher: matchEntry.recommendedEdition.publisher,
      publishedYear: matchEntry.recommendedEdition.publishedYear,
      totalPages: matchEntry.recommendedEdition.totalPages,
      synopsis: matchEntry.work.synopsis,
      genres: matchEntry.work.genres,
      coverUrl: matchEntry.recommendedEdition.coverUrl,
      externalRating: matchEntry.work.externalRating,
      externalRatingsCount: matchEntry.work.externalRatingsCount,
      externalRatingSource: matchEntry.work.externalRatingSource,
    };

    const finalTitle = match.title.trim() || title;
    const finalAuthors = match.authors.length > 0 ? match.authors : authors;
    const finalKey = buildRecommendationKey(finalTitle, finalAuthors);

    if (
      ctx.seenKeys.has(finalKey) ||
      isExcluded(ctx.exclusionIndex, finalTitle, finalAuthors, match.isbn)
    ) {
      return null;
    }

    ctx.seenKeys.add(candidateKey);
    ctx.seenKeys.add(finalKey);

    const resolvedSynopsis = await resolvePortugueseSynopsis(ctx.metadataClient, {
      title: finalTitle,
      authors: finalAuthors,
      isbn: match.isbn,
      synopsis: match.synopsis,
    });

    return {
      id: crypto.randomUUID(),
      title: finalTitle,
      authors: finalAuthors,
      isbn: match.isbn,
      language: match.language,
      publisher: match.publisher,
      publishedYear: match.publishedYear,
      totalPages: match.totalPages,
      synopsis: resolvedSynopsis.synopsis,
      genres: match.genres,
      coverUrl: match.coverUrl,
      externalRating: match.externalRating,
      externalRatingsCount: match.externalRatingsCount,
      externalRatingSource: match.externalRatingSource,
      externalProvider: matchEntry.work.provider,
      externalWorkId: matchEntry.work.workId,
      reason,
      status: 'active',
      savedBookId: null,
    };
  } catch {
    // Se a pós-validação falhar para um candidato, ele é descartado com segurança.
    return null;
  }
}

async function validateCandidateList(
  ctx: CandidateValidationContext,
  candidates: readonly LlmRecommendationCandidate[],
  limit: number,
): Promise<RecommendationCard[]> {
  const validated: RecommendationCard[] = [];
  for (const candidate of candidates) {
    if (validated.length >= limit) break;
    const card = await validateAndEnrichCandidate(ctx, candidate);
    if (card) {
      validated.push(card);
    }
  }
  return validated;
}

export async function generateRecommendationsWithValidation(
  llmProvider: LlmProvider,
  metadataClient: BookMetadataClient,
  options: {
    books: readonly BookRow[];
    dismissed: readonly DismissedRecommendationRow[];
    previousCache: RecommendationsCache | null;
  },
): Promise<{
  payload: RecommendationsPayload;
  librarySnapshotCount: number;
}> {
  const input = buildRecommendationInput(options);
  const rawResult = await llmProvider.generateRecommendations(input);

  const ctx: CandidateValidationContext = {
    metadataClient,
    preferredLanguages: input.preferredLanguages,
    allowedLanguageSet: new Set(input.preferredLanguages),
    exclusionIndex: createExclusionIndex(options.books, options.dismissed),
    seenKeys: new Set<string>(),
  };

  const forYou = await validateCandidateList(ctx, rawResult.forYou, MAX_FOR_YOU_ITEMS);

  const anchorById = new Map(input.anchors.map((anchor) => [anchor.bookId, anchor]));
  const becauseYouRead: BecauseYouReadGroup[] = [];

  for (const group of rawResult.becauseYouRead) {
    if (becauseYouRead.length >= MAX_BECAUSE_YOU_READ_SHELVES) break;
    const anchor = anchorById.get(group.anchorBookId);
    if (!anchor) continue;
    if (becauseYouRead.some((existing) => existing.anchorBookId === anchor.bookId)) continue;

    const groupItems = await validateCandidateList(ctx, group.items, MAX_BECAUSE_YOU_READ_ITEMS);
    if (groupItems.length > 0) {
      becauseYouRead.push({
        anchorBookId: anchor.bookId,
        anchorBookTitle: anchor.title,
        items: groupItems,
      });
    }
  }

  return {
    payload: {
      forYou,
      becauseYouRead,
    },
    librarySnapshotCount: countBooksWithRecommendationSignal(options.books),
  };
}
