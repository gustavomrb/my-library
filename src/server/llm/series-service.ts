import type { DetectSeriesResponse, DetectedKnownVolume } from '../../shared/series.js';
import { compareSeriesVolumes, normalizeSeriesName } from '../../shared/series.js';
import { normalizeSearchText } from '../../shared/text.js';
import { searchBooksMetadata } from '../metadata/cascade.js';
import type { BookMetadataClient } from '../metadata/types.js';
import type { LlmProvider, SeriesDetectionInput } from './types.js';

function isPortugueseLanguage(language: string | null): boolean {
  if (!language) return false;
  const norm = normalizeSearchText(language);
  return norm === 'pt' || norm.startsWith('pt-') || norm === 'por' || norm.startsWith('portugues');
}

function titlesLookSimilar(expectedTitle: string, candidateTitle: string): boolean {
  const a = normalizeSearchText(expectedTitle);
  const b = normalizeSearchText(candidateTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  // Permite subtítulo no candidato (ex.: "O Poço da Ascensão: Livro 2"), mas evita
  // casar um título mais curto (ex.: "Duna") com outro volume da mesma Série ("Messias de Duna").
  return b.startsWith(`${a} `);
}

function authorsOverlap(
  expectedAuthors: readonly string[],
  candidateAuthors: readonly string[],
): boolean {
  if (expectedAuthors.length === 0 || candidateAuthors.length === 0) return true;
  const expectedSet = expectedAuthors.map((author) => normalizeSearchText(author));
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

async function enrichKnownVolumeOpportunistically(
  metadataClient: BookMetadataClient,
  volume: { title: string; authors: string[]; volumeNumber: number | null },
  fallbackAuthors: readonly string[],
  language: string | null,
): Promise<DetectedKnownVolume> {
  const effectiveAuthors = volume.authors.length > 0 ? volume.authors : [...fallbackAuthors];
  const base: DetectedKnownVolume = {
    title: volume.title,
    authors: effectiveAuthors,
    volumeNumber: volume.volumeNumber,
    isbn: null,
    coverUrl: null,
    externalRating: null,
    externalRatingsCount: null,
    externalRatingSource: null,
  };

  try {
    const query = [volume.title, effectiveAuthors[0] ?? ''].filter(Boolean).join(' ').trim();
    if (!query) return base;
    const langFilter = isPortugueseLanguage(language) ? 'pt' : 'all';
    const response = await searchBooksMetadata(metadataClient, query, langFilter);
    const match = response.results.find(
      (candidate) =>
        titlesLookSimilar(volume.title, candidate.title) &&
        authorsOverlap(effectiveAuthors, candidate.authors),
    );
    if (!match) {
      return base;
    }

    return {
      title: volume.title,
      authors: effectiveAuthors.length > 0 ? effectiveAuthors : match.authors,
      volumeNumber: volume.volumeNumber,
      isbn: match.isbn,
      coverUrl: match.coverUrl,
      externalRating: match.externalRating,
      externalRatingsCount: match.externalRatingsCount,
      externalRatingSource: match.externalRatingSource,
    };
  } catch {
    // Validação oportunista: falha nas bases externas nunca bloqueia a detecção da Série.
    return base;
  }
}

export async function detectSeriesWithValidation(
  llmProvider: LlmProvider,
  metadataClient: BookMetadataClient,
  input: SeriesDetectionInput,
): Promise<DetectSeriesResponse> {
  // Constrói um objeto novo garantindo que APENAS título, Autores e idioma cheguem ao LLM.
  const strictInput: SeriesDetectionInput = {
    title: input.title.trim(),
    authors: input.authors.map((a) => a.trim()).filter(Boolean),
    language: input.language?.trim() || null,
  };

  const detected = await llmProvider.detectSeries(strictInput);
  const seriesName = detected.seriesName?.trim() || null;

  if (!seriesName || normalizeSeriesName(seriesName).length === 0) {
    return {
      found: false,
      seriesName: null,
      volumeNumber: null,
      knownVolumes: [],
    };
  }

  const dedupedRaw: Array<{ title: string; authors: string[]; volumeNumber: number | null }> = [];
  const seenKeys = new Set<string>();
  for (const item of detected.knownVolumes) {
    const title = item.title.trim();
    if (!title) continue;
    const key = `${normalizeSearchText(title)}::${item.volumeNumber ?? ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    dedupedRaw.push({
      title,
      authors: item.authors.map((a) => a.trim()).filter(Boolean),
      volumeNumber:
        item.volumeNumber !== null && Number.isFinite(item.volumeNumber) && item.volumeNumber >= 0
          ? Math.round(item.volumeNumber * 100) / 100
          : null,
    });
  }

  const enriched = await Promise.all(
    dedupedRaw.slice(0, 30).map((vol) =>
      enrichKnownVolumeOpportunistically(
        metadataClient,
        vol,
        strictInput.authors,
        strictInput.language,
      ),
    ),
  );

  enriched.sort(compareSeriesVolumes);

  return {
    found: true,
    seriesName,
    volumeNumber:
      detected.volumeNumber !== null &&
      Number.isFinite(detected.volumeNumber) &&
      detected.volumeNumber >= 0
        ? Math.round(detected.volumeNumber * 100) / 100
        : null,
    knownVolumes: enriched,
  };
}
