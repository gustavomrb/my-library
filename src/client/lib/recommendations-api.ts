import type {
  DismissRecommendationInput,
  DismissRecommendationResponse,
  GenerateRecommendationsResponse,
  UpdateRecommendationItemInput,
  UpdateRecommendationItemResponse,
} from '@shared/recommendations';
import { requestJson, type ApiResult } from './api';

export async function generateRecommendations(): Promise<
  ApiResult<GenerateRecommendationsResponse>
> {
  return requestJson<GenerateRecommendationsResponse>(
    '/api/recommendations/generate',
    { method: 'POST' },
    'Não foi possível gerar novas Recomendações agora. Suas Recomendações anteriores continuam disponíveis.',
  );
}

export async function dismissRecommendation(
  input: DismissRecommendationInput,
): Promise<ApiResult<DismissRecommendationResponse>> {
  return requestJson<DismissRecommendationResponse>(
    '/api/recommendations/dismiss',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Não foi possível dispensar esta Recomendação.',
  );
}

export async function updateRecommendationItem(
  itemId: string,
  input: UpdateRecommendationItemInput,
): Promise<ApiResult<UpdateRecommendationItemResponse>> {
  return requestJson<UpdateRecommendationItemResponse>(
    `/api/recommendations/items/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Não foi possível atualizar o estado desta Recomendação.',
  );
}
