import { z } from 'zod';
import {
  LlmProviderUnavailableError,
  type LlmProvider,
  type LlmRecommendationsResult,
  type LlmSeriesDetectionResult,
  type RecommendationGenerationInput,
  type SeriesDetectionInput,
  type StructuredBookSignal,
} from './types.js';

export interface GeminiLlmProviderOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TIMEOUT_MS = 12000;

const geminiSeriesResponseSchema = z.object({
  seriesName: z.union([z.string(), z.null()]).optional().default(null),
  volumeNumber: z.union([z.number(), z.string(), z.null()]).optional().default(null),
  knownVolumes: z
    .array(
      z.object({
        title: z.string(),
        authors: z.array(z.string()).optional().default([]),
        volumeNumber: z.union([z.number(), z.string(), z.null()]).optional().default(null),
      }),
    )
    .optional()
    .default([]),
});

function parseVolumeNumber(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(num) || num < 0 || num > 9999.99) return null;
  return Math.round(num * 100) / 100;
}

function buildSeriesPrompt(input: SeriesDetectionInput): string {
  const languageLine = input.language ? `Idioma: ${input.language}` : 'Idioma: não informado';
  return [
    'Identifique se o livro abaixo faz parte de uma série literária.',
    `Título: ${input.title}`,
    `Autores: ${input.authors.join(', ')}`,
    languageLine,
    '',
    'Responda APENAS com um JSON válido seguindo exatamente este formato:',
    '{',
    '  "seriesName": "Nome da série ou null se for livro único",',
    '  "volumeNumber": 1,',
    '  "knownVolumes": [',
    '    { "title": "Título do volume", "authors": ["Autor"], "volumeNumber": 1 }',
    '  ]',
    '}',
    '',
    'Regras:',
    '- Se o livro não fizer parte de uma série, retorne "seriesName": null, "volumeNumber": null e "knownVolumes": [].',
    '- Prefira títulos em português brasileiro quando o idioma for português; caso contrário, use o idioma informado ou original.',
    '- Aceite números decimais para novelas/prequelas (ex.: 0.5, 1.5). Use null quando o volume não tiver numeração clara.',
    '- Liste apenas volumes reais e publicados da série em "knownVolumes" (máximo 30).',
  ].join('\n');
}

const geminiRecommendationCandidateSchema = z.object({
  title: z.string(),
  authors: z.array(z.string()).optional().default([]),
  reason: z.string().optional().default(''),
});

const geminiRecommendationsResponseSchema = z.object({
  forYou: z.array(geminiRecommendationCandidateSchema).optional().default([]),
  becauseYouRead: z
    .array(
      z.object({
        anchorBookId: z.string(),
        items: z.array(geminiRecommendationCandidateSchema).optional().default([]),
      }),
    )
    .optional()
    .default([]),
});

function formatSignalList(items: readonly StructuredBookSignal[]): string {
  if (items.length === 0) return '(nenhum)';
  return items
    .map((item) => {
      const parts = [
        `"${item.title}" de ${item.authors.join(', ')}`,
        item.genres.length > 0 ? `gêneros: ${item.genres.join(', ')}` : null,
        item.language ? `idioma: ${item.language}` : null,
        item.ratingStars !== null ? `estrelas: ${item.ratingStars}` : null,
        item.isFavorite ? 'favorito: sim' : null,
        `estado: ${item.readingStatus}`,
        item.abandonmentReason ? `motivo_abandono: ${item.abandonmentReason}` : null,
        item.weight === 'high' ? 'peso_negativo: alto' : null,
      ].filter(Boolean);
      return `- ${parts.join(' | ')}`;
    })
    .join('\n');
}

function buildRecommendationsPrompt(input: RecommendationGenerationInput): string {
  const languagesText = input.preferredLanguages.join(', ');
  const anchorsText =
    input.anchors.length > 0
      ? input.anchors
          .map(
            (anchor) =>
              `- anchorBookId="${anchor.bookId}" | "${anchor.title}" de ${anchor.authors.join(', ')}${
                anchor.genres.length > 0 ? ` (${anchor.genres.join(', ')})` : ''
              }`,
          )
          .join('\n')
      : '(nenhuma âncora disponível — retorne becauseYouRead como lista vazia [])';

  const exclusionsText =
    input.excludeTitles.length > 0
      ? input.excludeTitles
          .slice(0, 120)
          .map((item) => `- "${item.title}" (${item.authors[0] ?? ''})`)
          .join('\n')
      : '(nenhum)';

  return [
    'Você é um curador literário pessoal. Gere Recomendações de livros REAIS e publicados para uma leitora individual, usando exclusivamente os sinais estruturados abaixo.',
    '',
    `Idiomas permitidos (priorize fortemente português brasileiro): ${languagesText}`,
    '',
    '=== FAIXA 1 — POSITIVO MÁXIMO (Favoritos e 4,5–5,0 estrelas) ===',
    formatSignalList(input.profile.topPositive),
    '',
    '=== FAIXA 2 — POSITIVO (3,5–4,0 estrelas e Lido/Lendo sem estrelas) ===',
    formatSignalList(input.profile.positive),
    '',
    '=== FAIXA 3 — NEUTRO (2,5–3,0 estrelas e Abandonado por momento errado/outro) ===',
    formatSignalList(input.profile.neutral),
    '',
    '=== FAIXA 4 — NEGATIVO (0,5–2,0 estrelas e abandonos por estilo/tema — dê peso maior a peso_negativo: alto) ===',
    formatSignalList(input.profile.negative),
    '',
    '=== ÂNCORAS PARA "PORQUE VOCÊ LEU" ===',
    anchorsText,
    '',
    '=== TÍTULOS PROIBIDOS (já na Biblioteca ou dispensados — NUNCA recomende nenhum deles) ===',
    exclusionsText,
    '',
    'Responda APENAS com um JSON válido seguindo exatamente este formato:',
    '{',
    '  "forYou": [',
    '    { "title": "Título real do livro", "authors": ["Nome do Autor"], "reason": "Explicação curta e personalizada em português do Brasil (1 a 2 frases)." }',
    '  ],',
    '  "becauseYouRead": [',
    '    {',
    '      "anchorBookId": "ID exato da âncora",',
    '      "items": [',
    '        { "title": "Título real do livro", "authors": ["Nome do Autor"], "reason": "Explicação curta em português ligando ao livro âncora." }',
    '      ]',
    '    }',
    '  ]',
    '}',
    '',
    'Regras obrigatórias:',
    '- Sugira cerca de 18 a 20 candidatos reais no total: 8 a 10 itens em "forYou" e 5 itens para cada âncora listada em "becauseYouRead".',
    '- Todos os títulos devem existir de verdade (nunca invente livros ou autores).',
    '- Nunca repita títulos entre "forYou" e "becauseYouRead", nem recomende livros da lista de títulos proibidos.',
    '- Priorize edições em português brasileiro; só inclua outro idioma se estiver listado nos idiomas permitidos.',
    '- Escreva cada "reason" em português brasileiro natural, calmo e personalizado ao perfil da leitora.',
  ].join('\n');
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1]!.trim() : trimmed;
}

export function createGeminiLlmProvider(options: GeminiLlmProviderOptions = {}): LlmProvider {
  const apiKey = options.apiKey?.trim();
  const model = options.model ?? DEFAULT_GEMINI_MODEL;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async detectSeries(input: SeriesDetectionInput): Promise<LlmSeriesDetectionResult> {
      if (!apiKey) {
        throw new LlmProviderUnavailableError(
          'A identificação automática de Séries via IA não está configurada no servidor.',
        );
      }

      // Garante que apenas título, Autores e idioma são enviados no prompt.
      const strictInput: SeriesDetectionInput = {
        title: input.title,
        authors: [...input.authors],
        language: input.language,
      };

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: buildSeriesPrompt(strictInput) }],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        });
      } catch {
        throw new LlmProviderUnavailableError();
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        throw new LlmProviderUnavailableError();
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new LlmProviderUnavailableError();
      }

      const rawText = (
        payload as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        }
      )?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!rawText) {
        return { seriesName: null, volumeNumber: null, knownVolumes: [] };
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(stripJsonCodeFences(rawText));
      } catch {
        throw new LlmProviderUnavailableError();
      }

      const validated = geminiSeriesResponseSchema.safeParse(parsedJson);
      if (!validated.success) {
        return { seriesName: null, volumeNumber: null, knownVolumes: [] };
      }

      const seriesName = validated.data.seriesName?.trim() || null;
      if (!seriesName) {
        return { seriesName: null, volumeNumber: null, knownVolumes: [] };
      }

      return {
        seriesName,
        volumeNumber: parseVolumeNumber(validated.data.volumeNumber),
        knownVolumes: validated.data.knownVolumes
          .map((item) => ({
            title: item.title.trim(),
            authors: item.authors.map((a) => a.trim()).filter(Boolean),
            volumeNumber: parseVolumeNumber(item.volumeNumber),
          }))
          .filter((item) => item.title.length > 0),
      };
    },

    async generateRecommendations(
      input: RecommendationGenerationInput,
    ): Promise<LlmRecommendationsResult> {
      if (!apiKey) {
        throw new LlmProviderUnavailableError(
          'O motor de Recomendações via IA não está configurado no servidor.',
        );
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), Math.max(timeoutMs, 20000));

      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: buildRecommendationsPrompt(input) }],
              },
            ],
            generationConfig: {
              temperature: 0.5,
              responseMimeType: 'application/json',
            },
          }),
          signal: controller.signal,
        });
      } catch {
        throw new LlmProviderUnavailableError(
          'Não foi possível gerar novas Recomendações agora. Suas Recomendações anteriores continuam disponíveis.',
        );
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        if (response.status === 429) {
          throw new LlmProviderUnavailableError(
            'O limite temporário do provedor de IA foi atingido. Tente novamente mais tarde.',
          );
        }
        throw new LlmProviderUnavailableError(
          'Não foi possível gerar novas Recomendações agora. Tente novamente em instantes.',
        );
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new LlmProviderUnavailableError();
      }

      const rawText = (
        payload as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        }
      )?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!rawText) {
        throw new LlmProviderUnavailableError();
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(stripJsonCodeFences(rawText));
      } catch {
        throw new LlmProviderUnavailableError();
      }

      const validated = geminiRecommendationsResponseSchema.safeParse(parsedJson);
      if (!validated.success) {
        throw new LlmProviderUnavailableError();
      }

      return {
        forYou: validated.data.forYou
          .map((item) => ({
            title: item.title.trim(),
            authors: item.authors.map((a) => a.trim()).filter(Boolean),
            reason: item.reason.trim(),
          }))
          .filter((item) => item.title.length > 0 && item.authors.length > 0 && item.reason.length > 0),
        becauseYouRead: validated.data.becauseYouRead.map((group) => ({
          anchorBookId: group.anchorBookId.trim(),
          items: group.items
            .map((item) => ({
              title: item.title.trim(),
              authors: item.authors.map((a) => a.trim()).filter(Boolean),
              reason: item.reason.trim(),
            }))
            .filter(
              (item) => item.title.length > 0 && item.authors.length > 0 && item.reason.length > 0,
            ),
        })),
      };
    },
  };
}
