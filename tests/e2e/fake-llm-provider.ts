import type {
  LlmProvider,
  LlmSeriesDetectionResult,
  SeriesDetectionInput,
} from '../../src/server/llm/types.js';
import { normalizeSearchText } from '../../src/shared/text.js';

export function createE2eFakeLlmProvider(): LlmProvider {
  return {
    async detectSeries(input: SeriesDetectionInput): Promise<LlmSeriesDetectionResult> {
      const normalizedTitle = normalizeSearchText(input.title);

      if (normalizedTitle.includes('duna') || normalizedTitle.includes('dune')) {
        return {
          seriesName: 'Crônicas de Duna',
          volumeNumber: 1,
          knownVolumes: [
            { title: 'Prelúdio de Arrakis', authors: ['Frank Herbert'], volumeNumber: 0.5 },
            { title: 'Duna', authors: ['Frank Herbert'], volumeNumber: 1 },
            { title: 'Contos do Deserto', authors: ['Frank Herbert'], volumeNumber: 1.5 },
            { title: 'Messias de Duna', authors: ['Frank Herbert'], volumeNumber: 2 },
            { title: 'Apêndice de Arrakis', authors: ['Frank Herbert'], volumeNumber: null },
          ],
        };
      }

      if (normalizedTitle.includes('mar ceruleo')) {
        return {
          seriesName: 'Mar Cerúleo',
          volumeNumber: 1,
          knownVolumes: [
            { title: 'A Casa no Mar Cerúleo', authors: ['TJ Klune'], volumeNumber: 1 },
            { title: 'Em Algum Lugar Além do Mar', authors: ['TJ Klune'], volumeNumber: 2 },
          ],
        };
      }

      return {
        seriesName: null,
        volumeNumber: null,
        knownVolumes: [],
      };
    },
  };
}
