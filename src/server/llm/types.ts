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

export interface LlmProvider {
  detectSeries(input: SeriesDetectionInput): Promise<LlmSeriesDetectionResult>;
}

export class LlmProviderUnavailableError extends Error {
  constructor(
    message = 'O serviço de identificação de Séries está indisponível no momento. Tente novamente em instantes.',
  ) {
    super(message);
    this.name = 'LlmProviderUnavailableError';
  }
}
