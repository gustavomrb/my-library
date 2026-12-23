import {
  type ExternalEdition,
  type ExternalWork,
  type MetadataProvider,
  type SearchLangFilter,
} from '@shared/metadata';
import {
  fetchWorkEditions,
  lookupExternalBookByIsbn,
} from './books-api';

export interface KnownVolumeResolutionInput {
  title: string;
  authors: string[];
  isbn: string | null;
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  externalProvider?: MetadataProvider | null;
  externalWorkId?: string | null;
}

export interface ResolvedKnownVolumeEditions {
  source: 'work' | 'isbn' | 'fallback';
  work: ExternalWork;
  editions: ExternalEdition[];
  fallbackEdition: ExternalEdition;
  matchedEditionId: string | null;
  effectiveLang: SearchLangFilter;
  providersUsed: MetadataProvider[];
  matchIsbn: string | null;
  notice: string | null;
  degraded: boolean;
}

function buildFallbackSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'volume'
  );
}

export function buildFallbackFromKnownVolume(volume: KnownVolumeResolutionInput): {
  work: ExternalWork;
  edition: ExternalEdition;
} {
  const provider: MetadataProvider =
    volume.externalProvider ?? volume.externalRatingSource ?? 'hardcover';
  const slug = buildFallbackSlug(volume.title);
  const workId = volume.externalWorkId?.trim() || `series-fallback-${slug}`;
  const editionId = volume.externalWorkId?.trim()
    ? `series-fallback-ed-${volume.externalWorkId.trim()}`
    : `series-fallback-ed-${slug}`;

  const work: ExternalWork = {
    provider,
    workId,
    title: volume.title,
    authors: [...volume.authors],
    synopsis: null,
    genres: [],
    externalRating: volume.externalRating,
    externalRatingsCount: volume.externalRatingsCount,
    externalRatingSource: volume.externalRatingSource,
    editionsCount: 1,
  };

  const edition: ExternalEdition = {
    editionId,
    title: volume.title,
    subtitle: null,
    isbn: volume.isbn,
    publisher: null,
    publishedYear: null,
    totalPages: null,
    audioSeconds: null,
    language: null,
    languageVariant: null,
    coverUrl: volume.coverUrl,
    readingFormat: null,
    editionFormat: null,
    usersCount: null,
    score: 0,
    isRecommended: true,
    matchesIsbn: Boolean(volume.isbn),
  };

  return { work, edition };
}

export async function resolveKnownVolumeEditions(
  volume: KnownVolumeResolutionInput,
  lang: SearchLangFilter = 'pt',
): Promise<ResolvedKnownVolumeEditions> {
  const fallback = buildFallbackFromKnownVolume(volume);
  const hasHardcoverWorkId =
    volume.externalProvider === 'hardcover' && Boolean(volume.externalWorkId?.trim());

  // 1. Prioridade: externalProvider === 'hardcover' + externalWorkId
  if (hasHardcoverWorkId) {
    const workId = volume.externalWorkId!.trim();
    const res = await fetchWorkEditions('hardcover', workId, lang);
    if (res.ok && res.data.editions.length > 0) {
      return {
        source: 'work',
        work: res.data.work,
        editions: res.data.editions,
        fallbackEdition: fallback.edition,
        matchedEditionId: null,
        effectiveLang: res.data.effectiveLang,
        providersUsed: res.data.providersUsed,
        matchIsbn: volume.isbn,
        notice: res.data.warning ?? null,
        degraded: false,
      };
    }

    if (!res.ok) {
      // Em offline, rate_limited ou erro de rede, degrada imediatamente com os dados básicos
      // (evita disparar segunda requisição desnecessária contra a Hardcover).
      if (res.status !== 404) {
        return {
          source: 'fallback',
          work: fallback.work,
          editions: [fallback.edition],
          fallbackEdition: fallback.edition,
          matchedEditionId: fallback.edition.editionId,
          effectiveLang: lang,
          providersUsed: [fallback.work.provider],
          matchIsbn: volume.isbn,
          notice: `${res.message.replace(
            'Exibindo a Edição recomendada já carregada.',
            'Exibindo os dados básicos do volume.',
          )}`,
          degraded: true,
        };
      }
    }
  }

  // 2. Fallback por ISBN (volumes legados sem externalWorkId ou Work ID não encontrado)
  if (volume.isbn) {
    const isbnRes = await lookupExternalBookByIsbn(volume.isbn, lang);
    if (isbnRes.ok && isbnRes.data.work && isbnRes.data.editions.length > 0) {
      return {
        source: 'isbn',
        work: isbnRes.data.work,
        editions: isbnRes.data.editions,
        fallbackEdition: fallback.edition,
        matchedEditionId: isbnRes.data.matchedEditionId,
        effectiveLang: isbnRes.data.effectiveLang,
        providersUsed: isbnRes.data.providersUsed,
        matchIsbn: volume.isbn,
        notice: isbnRes.data.warning ?? null,
        degraded: false,
      };
    }

    return {
      source: 'fallback',
      work: fallback.work,
      editions: [fallback.edition],
      fallbackEdition: fallback.edition,
      matchedEditionId: fallback.edition.editionId,
      effectiveLang: lang,
      providersUsed: [fallback.work.provider],
      matchIsbn: volume.isbn,
      notice: isbnRes.ok
        ? 'Não encontramos outras Edições para o ISBN deste volume. Você pode prosseguir com os dados básicos ou buscar a Obra por título e Autor.'
        : 'Não foi possível consultar as bases externas agora. Você pode prosseguir com os dados básicos do volume ou tentar novamente.',
      degraded: !isbnRes.ok,
    };
  }

  // 3. Fallback sem bloqueio com os dados básicos do volume
  return {
    source: 'fallback',
    work: fallback.work,
    editions: [fallback.edition],
    fallbackEdition: fallback.edition,
    matchedEditionId: fallback.edition.editionId,
    effectiveLang: lang,
    providersUsed: [fallback.work.provider],
    matchIsbn: null,
    notice:
      'Exibindo os dados básicos deste volume. Você pode prosseguir agora ou buscar esta Obra por título e Autor para ver outras Edições.',
    degraded: false,
  };
}
