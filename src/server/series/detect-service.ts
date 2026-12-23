import type { DetectSeriesResponse } from '../../shared/series.js';
import { formatHardcoverWarning, normalizeRawSeriesMetadata } from '../metadata/cascade.js';
import type { BookMetadataClient, SeriesDetectionQuery } from '../metadata/types.js';

export async function detectSeriesFromHardcover(
  metadataClient: BookMetadataClient,
  input: SeriesDetectionQuery,
): Promise<DetectSeriesResponse> {
  // Constrói um objeto novo garantindo que APENAS título, Autores, idioma e externalWorkId opcional cheguem à Hardcover.
  const externalWorkId = input.externalWorkId?.trim() || null;
  const strictInput: SeriesDetectionQuery = {
    title: input.title.trim(),
    authors: input.authors.map((a) => a.trim()).filter(Boolean),
    language: input.language?.trim() || null,
    ...(externalWorkId ? { externalWorkId } : {}),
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
      warning: formatHardcoverWarning(error, 'series'),
    };
  }

  const normalized = normalizeRawSeriesMetadata(detected, strictInput.authors, 'hardcover');
  if (!normalized) {
    return {
      found: false,
      seriesName: null,
      volumeNumber: null,
      knownVolumes: [],
    };
  }

  return {
    found: true,
    seriesName: normalized.seriesName,
    volumeNumber: normalized.volumeNumber,
    knownVolumes: normalized.knownVolumes,
  };
}
