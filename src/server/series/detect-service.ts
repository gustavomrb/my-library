import { normalizeIsbn } from '../../shared/metadata.js';
import type { DetectSeriesResponse, DetectedKnownVolume } from '../../shared/series.js';
import { compareSeriesVolumes, normalizeSeriesName } from '../../shared/series.js';
import { normalizeSearchText } from '../../shared/text.js';
import { sanitizeCoverUrl } from '../metadata/cascade.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type SeriesDetectionQuery,
} from '../metadata/types.js';

function formatHardcoverSeriesWarning(error: unknown): string {
  if (error instanceof HardcoverUnavailableError) {
    if (error.reason === 'missing_token') {
      return 'Hardcover não configurado no servidor (HARDCOVER_API_TOKEN ausente). Não foi possível consultar Séries automaticamente.';
    }
    if (error.reason === 'rate_limited') {
      return 'Limite de consultas da Hardcover atingido temporariamente. Tente novamente em instantes.';
    }
  }
  return 'A Hardcover está indisponível no momento. Não foi possível consultar Séries automaticamente.';
}

function sanitizeRating(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  if (raw < 0 || raw > 5) return null;
  return Math.round(raw * 100) / 100;
}

function sanitizeRatingsCount(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  const rounded = Math.round(raw);
  if (rounded < 0 || rounded > 100_000_000) return null;
  return rounded;
}

function sanitizeVolumeNumber(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  if (raw < 0 || raw > 9999.99) return null;
  return Math.round(raw * 100) / 100;
}

export async function detectSeriesFromHardcover(
  metadataClient: BookMetadataClient,
  input: SeriesDetectionQuery,
): Promise<DetectSeriesResponse> {
  // Constrói um objeto novo garantindo que APENAS título, Autores e idioma cheguem à Hardcover.
  const strictInput: SeriesDetectionQuery = {
    title: input.title.trim(),
    authors: input.authors.map((a) => a.trim()).filter(Boolean),
    language: input.language?.trim() || null,
  };

  let detected;
  try {
    detected = await metadataClient.detectHardcoverSeries(strictInput);
  } catch (error) {
    return {
      found: false,
      seriesName: null,
      volumeNumber: null,
      knownVolumes: [],
      warning: formatHardcoverSeriesWarning(error),
    };
  }

  const seriesName = detected?.seriesName?.trim() || null;
  if (!detected || !seriesName || normalizeSeriesName(seriesName).length === 0) {
    return {
      found: false,
      seriesName: null,
      volumeNumber: null,
      knownVolumes: [],
    };
  }

  const knownVolumes: DetectedKnownVolume[] = [];
  const seenKeys = new Set<string>();

  for (const item of detected.knownVolumes) {
    const title = item.title.trim();
    if (!title) continue;
    const volumeNumber = sanitizeVolumeNumber(item.volumeNumber);
    const key = `${normalizeSearchText(title)}::${volumeNumber ?? ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const authors = item.authors.map((a) => a.trim()).filter(Boolean);
    const normalizedRating = sanitizeRating(item.externalRating);
    const normalizedRatingsCount =
      normalizedRating !== null ? sanitizeRatingsCount(item.externalRatingsCount) : null;

    knownVolumes.push({
      title,
      authors: authors.length > 0 ? authors : [...strictInput.authors],
      volumeNumber,
      isbn: normalizeIsbn(item.isbn),
      coverUrl: sanitizeCoverUrl(item.coverUrl),
      externalRating: normalizedRating,
      externalRatingsCount: normalizedRatingsCount,
      externalRatingSource: normalizedRating !== null ? 'hardcover' : null,
    });
  }

  knownVolumes.sort(compareSeriesVolumes);

  return {
    found: true,
    seriesName,
    volumeNumber: sanitizeVolumeNumber(detected.volumeNumber),
    knownVolumes: knownVolumes.slice(0, 50),
  };
}
