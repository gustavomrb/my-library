import { z } from 'zod';
import {
  LlmProviderUnavailableError,
  type LlmProvider,
  type LlmSeriesDetectionResult,
  type SeriesDetectionInput,
} from './types.js';

export interface GeminiLlmProviderOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash-lite';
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
  };
}
