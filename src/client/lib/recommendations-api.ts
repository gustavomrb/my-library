import type {
  DismissRecommendationInput,
  DismissRecommendationResponse,
  GenerateRecommendationsResponse,
  UpdateRecommendationItemInput,
  UpdateRecommendationItemResponse,
} from '@shared/recommendations';
import { requestJson, type ApiResult } from './api';
import {
  dismissRecommendationOfflineFirst,
  isAppOnline,
  updateCachedRecommendations,
  updateRecommendationItemOfflineFirst,
} from './offline-store';

export async function generateRecommendations(): Promise<
  ApiResult<GenerateRecommendationsResponse>
> {
  if (!isAppOnline()) {
    return {
      ok: false,
      message:
        'Sem conexão para gerar novas Recomendações agora. Suas Recomendações em cache continuam disponíveis.',
    };
  }
  const result = await requestJson<GenerateRecommendationsResponse>(
    '/api/recommendations/generate',
    { method: 'POST' },
    'Não foi possível gerar novas Recomendações agora. Suas Recomendações anteriores continuam disponíveis.',
  );
  if (result.ok) {
    await updateCachedRecommendations(result.data.cache);
  }
  return result;
}

export async function dismissRecommendation(
  input: DismissRecommendationInput,
): Promise<ApiResult<DismissRecommendationResponse>> {
  return dismissRecommendationOfflineFirst(input);
}

export async function updateRecommendationItem(
  itemId: string,
  input: UpdateRecommendationItemInput,
): Promise<ApiResult<UpdateRecommendationItemResponse>> {
  return updateRecommendationItemOfflineFirst(itemId, input);
}
