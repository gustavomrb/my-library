import type { AbandonmentReason, ReadingStatus } from '../../shared/books.js';

export interface SeriesDetectionInput {
  readonly title: string;
  readonly authors: readonly string[];
  readonly language: string | null;
}

export interface LlmDetectedKnownVolume {
  title: string;
  authors: string[];
  volumeNumber: number | null;
}

export interface LlmSeriesDetectionResult {
  seriesName: string | null;
  volumeNumber: number | null;
  knownVolumes: LlmDetectedKnownVolume[];
}

export interface StructuredBookSignal {
  readonly title: string;
  readonly authors: readonly string[];
  readonly genres: readonly string[];
  readonly language: string | null;
  readonly ratingStars: number | null;
  readonly isFavorite: boolean;
  readonly readingStatus: ReadingStatus;
  readonly abandonmentReason: AbandonmentReason | null;
  readonly weight?: 'normal' | 'high';
}

export interface RecommendationAnchorInput {
  readonly bookId: string;
  readonly title: string;
  readonly authors: readonly string[];
  readonly genres: readonly string[];
}

export interface RecommendationExclusionInput {
  readonly title: string;
  readonly authors: readonly string[];
}

export interface RecommendationGenerationInput {
  readonly preferredLanguages: readonly string[];
  readonly profile: {
    readonly topPositive: readonly StructuredBookSignal[];
    readonly positive: readonly StructuredBookSignal[];
    readonly neutral: readonly StructuredBookSignal[];
    readonly negative: readonly StructuredBookSignal[];
  };
  readonly anchors: readonly RecommendationAnchorInput[];
  readonly excludeTitles: readonly RecommendationExclusionInput[];
}

export interface LlmRecommendationCandidate {
  title: string;
  authors: string[];
  reason: string;
}

export interface LlmBecauseYouReadGroup {
  anchorBookId: string;
  items: LlmRecommendationCandidate[];
}

export interface LlmRecommendationsResult {
  forYou: LlmRecommendationCandidate[];
  becauseYouRead: LlmBecauseYouReadGroup[];
}

export interface LlmProvider {
  detectSeries(input: SeriesDetectionInput): Promise<LlmSeriesDetectionResult>;
  generateRecommendations(
    input: RecommendationGenerationInput,
  ): Promise<LlmRecommendationsResult>;
}

export class LlmProviderUnavailableError extends Error {
  constructor(
    message = 'O serviço de IA está indisponível no momento. Tente novamente em instantes.',
  ) {
    super(message);
    this.name = 'LlmProviderUnavailableError';
  }
}
