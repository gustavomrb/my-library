import {
  looksLikePortugueseSynopsis,
  type ExternalEdition,
  type ExternalWork,
  type SearchLangFilter,
} from '@shared/metadata';
import type { RecommendationCard } from '@shared/recommendations';
import {
  fetchWorkEditions,
  lookupExternalBookByIsbn,
  resolveExternalBookSynopsis,
  type WorkEditionsErrorKind,
} from './books-api';

export interface ResolvedRecommendationEditions {
  work: ExternalWork;
  editions: ExternalEdition[];
  effectiveLang: SearchLangFilter;
  matchedIsbn: string | null;
  isFallback: boolean;
  degraded: boolean;
  errorKind: WorkEditionsErrorKind | null;
  notice: string | null;
}

export function buildFallbackRecommendationWorkAndEditions(card: RecommendationCard): {
  work: ExternalWork;
  editions: ExternalEdition[];
} {
  const provider = card.externalProvider ?? card.externalRatingSource ?? 'hardcover';
  const work: ExternalWork = {
    provider,
    workId: card.externalWorkId ?? card.id,
    title: card.title,
    authors: [...card.authors],
    synopsis: card.synopsis,
    genres: [...card.genres],
    externalRating: card.externalRating,
    externalRatingsCount: card.externalRatingsCount,
    externalRatingSource: card.externalRatingSource,
    editionsCount: 1,
  };

  const edition: ExternalEdition = {
    editionId: `rec-saved-${card.id}`,
    title: card.title,
    subtitle: null,
    isbn: card.isbn,
    publisher: card.publisher,
    publishedYear: card.publishedYear,
    totalPages: card.totalPages,
    audioSeconds: null,
    language: card.language,
    languageVariant: null,
    coverUrl: card.coverUrl,
    readingFormat: null,
    editionFormat: null,
    usersCount: null,
    score: 0,
    isRecommended: true,
    matchesIsbn: false,
  };

  return { work, editions: [edition] };
}

/**
 * Resolve a Obra e suas Edições para um card de Recomendação seguindo estritamente:
 * 1) externalProvider === 'hardcover' && externalWorkId -> /api/books/works/hardcover/:workId/editions
 * 2) isbn -> /api/books/isbn/:isbn (recomendações legadas ou falha no passo 1)
 * 3) fallback sem bloqueio usando os dados já salvos no card.
 */
export async function resolveRecommendationEditions(
  card: RecommendationCard,
): Promise<ResolvedRecommendationEditions> {
  const fallback = buildFallbackRecommendationWorkAndEditions(card);

  if (card.externalProvider === 'hardcover' && card.externalWorkId) {
    const workRes = await fetchWorkEditions('hardcover', card.externalWorkId, 'pt');
    if (workRes.ok && workRes.data.editions.length > 0) {
      return {
        work: workRes.data.work,
        editions: workRes.data.editions,
        effectiveLang: workRes.data.effectiveLang,
        matchedIsbn: null,
        isFallback: false,
        degraded: false,
        errorKind: null,
        notice: workRes.data.warning ?? null,
      };
    }

    if (!workRes.ok && workRes.status !== 404) {
      // Em offline, rate_limited ou erro de rede, degrada imediatamente com a Edição salva
      // (evita disparar segunda requisição redundante contra a Hardcover).
      return {
        work: fallback.work,
        editions: fallback.editions,
        effectiveLang: 'pt',
        matchedIsbn: null,
        isFallback: true,
        degraded: true,
        errorKind: workRes.kind,
        notice: workRes.message.replace(
          'Exibindo a Edição recomendada já carregada.',
          'Exibindo a Edição já salva nesta Recomendação.',
        ),
      };
    }
  }

  if (card.isbn) {
    const isbnRes = await lookupExternalBookByIsbn(card.isbn, 'pt');
    if (isbnRes.ok && isbnRes.data.work !== null && isbnRes.data.editions.length > 0) {
      return {
        work: isbnRes.data.work,
        editions: isbnRes.data.editions,
        effectiveLang: isbnRes.data.effectiveLang,
        matchedIsbn: isbnRes.data.matchedEditionId ? card.isbn : null,
        isFallback: false,
        degraded: false,
        errorKind: null,
        notice: isbnRes.data.warning ?? null,
      };
    }

    if (!isbnRes.ok) {
      const errorKind: WorkEditionsErrorKind =
        isbnRes.status === 429
          ? 'rate_limited'
          : isbnRes.status === 0
            ? 'network'
            : 'request_failed';
      return {
        work: fallback.work,
        editions: fallback.editions,
        effectiveLang: 'pt',
        matchedIsbn: null,
        isFallback: true,
        degraded: true,
        errorKind,
        notice: `${isbnRes.message.replace(
          'Você pode cadastrar manualmente com o ISBN já preenchido.',
          'Exibindo a Edição já salva nesta Recomendação.',
        )}`,
      };
    }
  }

  return {
    work: fallback.work,
    editions: fallback.editions,
    effectiveLang: 'pt',
    matchedIsbn: null,
    isFallback: true,
    degraded: false,
    errorKind: null,
    notice:
      'Não foi possível carregar outras Edições agora. Exibindo a Edição já salva nesta Recomendação para você continuar.',
  };
}

export async function resolveRecommendationSynopsisOnDemand(
  work: ExternalWork,
  edition: ExternalEdition,
  card: RecommendationCard,
): Promise<string | null> {
  const candidateSynopsis = work.synopsis ?? card.synopsis;
  if (looksLikePortugueseSynopsis(candidateSynopsis)) {
    return candidateSynopsis;
  }

  const synopsisRes = await resolveExternalBookSynopsis({
    title: edition.title || work.title,
    authors: work.authors.length > 0 ? work.authors : card.authors,
    isbn: edition.isbn ?? card.isbn,
    synopsis: candidateSynopsis,
  });

  if (synopsisRes.ok) {
    return synopsisRes.data.synopsis ?? candidateSynopsis;
  }
  return candidateSynopsis;
}

export function buildRecommendationSearchQuery(card: RecommendationCard): string {
  const firstAuthor = card.authors[0]?.trim() ?? '';
  return `${card.title.trim()} ${firstAuthor}`.trim();
}
