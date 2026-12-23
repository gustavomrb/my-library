import type {
  DetectSeriesInput,
  DetectSeriesResponse,
  DismissKnownVolumeResponse,
  RefreshSeriesResponse,
  RenameSeriesInput,
  RenameSeriesResponse,
} from '@shared/series';
import { requestJson, type ApiResult } from './api';
import {
  dismissSeriesKnownVolumeOfflineFirst,
  isAppOnline,
  renameSeriesOfflineFirst,
  updateCachedSeriesKnownVolumes,
} from './offline-store';

export async function detectSeries(
  input: DetectSeriesInput,
  signal?: AbortSignal,
): Promise<ApiResult<DetectSeriesResponse>> {
  if (!isAppOnline()) {
    return {
      ok: false,
      message: 'A identificação automática de Série precisa de conexão com a internet.',
    };
  }
  return requestJson<DetectSeriesResponse>(
    '/api/series/detect',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        authors: input.authors,
        language: input.language ?? null,
        ...(input.externalWorkId ? { externalWorkId: input.externalWorkId } : {}),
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
  return renameSeriesOfflineFirst(id, input);
}

export async function refreshSeriesKnownVolumes(
  id: string,
): Promise<ApiResult<RefreshSeriesResponse>> {
  if (!isAppOnline()) {
    return {
      ok: false,
      message:
        'Atualizar volumes conhecidos da Série precisa de conexão com a internet. Os volumes já salvos continuam visíveis.',
    };
  }
  const result = await requestJson<RefreshSeriesResponse>(
    `/api/series/${encodeURIComponent(id)}/refresh`,
    { method: 'POST' },
    'Não foi possível atualizar os volumes conhecidos da Série.',
  );
  if (result.ok) {
    await updateCachedSeriesKnownVolumes(id, result.data.knownVolumes);
  }
  return result;
}

export async function dismissSeriesKnownVolume(
  seriesId: string,
  volumeId: string,
): Promise<ApiResult<DismissKnownVolumeResponse>> {
  return dismissSeriesKnownVolumeOfflineFirst(seriesId, volumeId);
}
