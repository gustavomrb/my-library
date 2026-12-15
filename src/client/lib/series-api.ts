import type {
  DetectSeriesInput,
  DetectSeriesResponse,
  DismissKnownVolumeResponse,
  RefreshSeriesResponse,
  RenameSeriesInput,
  RenameSeriesResponse,
} from '@shared/series';
import { requestJson, type ApiResult } from './api';

export async function detectSeries(
  input: DetectSeriesInput,
  signal?: AbortSignal,
): Promise<ApiResult<DetectSeriesResponse>> {
  return requestJson<DetectSeriesResponse>(
    '/api/series/detect',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        authors: input.authors,
        language: input.language ?? null,
      }),
      signal,
    },
    'Não foi possível identificar a Série no momento.',
  );
}

export async function renameSeries(
  id: string,
  input: RenameSeriesInput,
): Promise<ApiResult<RenameSeriesResponse>> {
  return requestJson<RenameSeriesResponse>(
    `/api/series/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Não foi possível renomear a Série.',
  );
}

export async function refreshSeriesKnownVolumes(
  id: string,
): Promise<ApiResult<RefreshSeriesResponse>> {
  return requestJson<RefreshSeriesResponse>(
    `/api/series/${encodeURIComponent(id)}/refresh`,
    { method: 'POST' },
    'Não foi possível atualizar os volumes conhecidos da Série.',
  );
}

export async function dismissSeriesKnownVolume(
  seriesId: string,
  volumeId: string,
): Promise<ApiResult<DismissKnownVolumeResponse>> {
  return requestJson<DismissKnownVolumeResponse>(
    `/api/series/${encodeURIComponent(seriesId)}/known-volumes/${encodeURIComponent(volumeId)}`,
    { method: 'DELETE' },
    'Não foi possível dispensar este volume.',
  );
}
