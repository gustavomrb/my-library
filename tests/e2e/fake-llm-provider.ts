import {
  LlmProviderUnavailableError,
  type LlmProvider,
  type LlmRecommendationsResult,
  type RecommendationGenerationInput,
} from '../../src/server/llm/types.js';
import { normalizeSearchText } from '../../src/shared/text.js';

export function createE2eFakeLlmProvider(): LlmProvider {
  return {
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
