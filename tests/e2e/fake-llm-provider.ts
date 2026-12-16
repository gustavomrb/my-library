import {
  LlmProviderUnavailableError,
  type LlmProvider,
  type LlmRecommendationsResult,
  type LlmSeriesDetectionResult,
  type RecommendationGenerationInput,
  type SeriesDetectionInput,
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

    async generateRecommendations(
      input: RecommendationGenerationInput,
    ): Promise<LlmRecommendationsResult> {
      const allSignals = [
        ...input.profile.topPositive,
        ...input.profile.positive,
        ...input.profile.neutral,
        ...input.profile.negative,
      ];

      if (
        allSignals.some((item) => normalizeSearchText(item.title).includes('simular falha ia'))
      ) {
        throw new LlmProviderUnavailableError(
          'O limite temporário do provedor de IA foi atingido. Tente novamente mais tarde.',
        );
      }

      return {
        forYou: [
          {
            title: 'Livro Inventado Pela IA',
            authors: ['Autor Inexistente'],
            reason: 'Candidato alucinado que deve ser descartado na pós-validação.',
          },
          {
            title: 'Circe',
            authors: ['Madeline Miller'],
            reason: 'Mitologia lírica e personagem marcante alinhada aos seus Favoritos.',
          },
          {
            title: 'A Canção de Aquiles',
            authors: ['Madeline Miller'],
            reason: 'Narrativa sensível e envolvente com forte carga emocional.',
          },
          {
            title: 'O Mar Sem Estrelas',
            authors: ['Erin Morgenstern'],
            reason: 'Fantasia atmosférica para quem aprecia mundos cheios de segredos.',
          },
          {
            title: 'O Nome do Vento',
            authors: ['Patrick Rothfuss'],
            reason: 'Construção de universo rica com prosa fluida e envolvente.',
          },
          {
            title: 'A Mão Esquerda da Escuridão',
            authors: ['Ursula K. Le Guin'],
            reason: 'Ficção especulativa profunda que dialoga com grandes clássicos.',
          },
        ],
        becauseYouRead: input.anchors.map((anchor, idx) => ({
          anchorBookId: anchor.bookId,
          items:
            idx === 0
              ? [
                  {
                    title: 'A Sombra do Vento',
                    authors: ['Carlos Ruiz Zafón'],
                    reason: `Mistério literário que conversa com a atmosfera de ${anchor.title}.`,
                  },
                  {
                    title: 'Pachinko',
                    authors: ['Min Jin Lee'],
                    reason: `Saga humana emocionante para quem gostou de ${anchor.title}.`,
                  },
                  {
                    title: 'O Conto da Aia',
                    authors: ['Margaret Atwood'],
                    reason: `Leitura impactante e reflexiva no mesmo fôlego de ${anchor.title}.`,
                  },
                ]
              : [
                  {
                    title: 'O Priorado da Laranjeira',
                    authors: ['Samantha Shannon'],
                    reason: `Fantasia épica envolvente recomendada a partir de ${anchor.title}.`,
                  },
                  {
                    title: 'A Guerra da Papoula',
                    authors: ['R. F. Kuang'],
                    reason: `Ritmo intenso e mundo fascinante para fãs de ${anchor.title}.`,
                  },
                  {
                    title: 'O Jardim Secreto',
                    authors: ['Frances Hodgson Burnett'],
                    reason: `Clássico acolhedor que ecoa a sensibilidade de ${anchor.title}.`,
                  },
                ],
        })),
      };
    },
  };
}
