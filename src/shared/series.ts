import { z } from 'zod';
import { METADATA_PROVIDERS, type MetadataProvider } from './metadata-providers.js';
import { normalizeSearchText } from './text.js';

export const normalizeSeriesName = normalizeSearchText;

export const seriesIdSchema = z.uuid('Identificador de Série inválido.');
export const seriesKnownVolumeIdSchema = z.uuid('Identificador de volume conhecido inválido.');

export const seriesNameSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome da Série.')
  .max(150, 'O nome da Série pode ter no máximo 150 caracteres.')
  .refine((value) => normalizeSeriesName(value).length > 0, {
    message: 'Informe um nome válido para a Série.',
  });

export const optionalSeriesVolumeSchema = z
  .union([
    z
      .number()
      .finite('O número do volume deve ser um número válido.')
      .min(0, 'O número do volume não pode ser negativo.')
      .max(9999.99, 'O número do volume é inválido.')
      .transform((value) => Math.round(value * 100) / 100),
    z.null(),
  ])
  .optional();

export const detectedKnownVolumeSchema = z.object({
  title: z.string().trim().min(1).max(500),
  authors: z
    .array(z.string().trim().min(1).max(200))
    .optional()
    .default([]),
  volumeNumber: optionalSeriesVolumeSchema.transform((value) =>
    value === undefined ? null : value,
  ),
  isbn: z.union([z.string().trim().max(32), z.null()]).optional().default(null),
  coverUrl: z
    .union([z.string().trim().max(2000), z.null()])
    .optional()
    .default(null),
  externalRating: z
    .union([z.number().finite().min(0).max(5), z.null()])
    .optional()
    .default(null),
  externalRatingsCount: z
    .union([z.number().int().min(0).max(100_000_000), z.null()])
    .optional()
    .default(null),
  externalRatingSource: z
    .union([z.enum(METADATA_PROVIDERS), z.null()])
    .optional()
    .default(null),
});

export const detectSeriesSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Informe o título do Livro.')
    .max(500, 'O título pode ter no máximo 500 caracteres.'),
  authors: z
    .array(z.string().trim())
    .transform((list) => list.filter((item) => item.length > 0))
    .refine((list) => list.length >= 1, {
      message: 'Informe ao menos um Autor.',
    }),
  language: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => {
      if (value === undefined || value === null) return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }),
});

export const renameSeriesSchema = z.object({
  name: seriesNameSchema,
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});

export type DetectSeriesInput = z.input<typeof detectSeriesSchema>;
export type RenameSeriesInput = z.input<typeof renameSeriesSchema>;
export type DetectedKnownVolume = z.infer<typeof detectedKnownVolumeSchema>;

export interface Series {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SeriesKnownVolume {
  id: string;
  seriesId: string;
  title: string;
  authors: string[];
  volumeNumber: number | null;
  isbn: string | null;
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  dismissed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DetectSeriesResponse {
  found: boolean;
  seriesName: string | null;
  volumeNumber: number | null;
  knownVolumes: DetectedKnownVolume[];
  warning?: string;
}

export interface RenameSeriesResponse {
  series: Series;
  mergedFromId: string | null;
  movedBookIds: string[];
}

export interface RefreshSeriesResponse {
  series: Series;
  knownVolumes: SeriesKnownVolume[];
  addedCount: number;
  updatedCount: number;
  warning?: string;
}

export interface DismissKnownVolumeResponse {
  dismissedId: string;
  volume: SeriesKnownVolume;
}

export function formatSeriesVolume(volume: number): string {
  const rounded = Math.round(volume * 100) / 100;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return String(rounded).replace('.', ',');
}

export function parseSeriesVolumeInput(
  raw: string,
): { ok: true; value: number | null } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return {
      ok: false,
      message: 'Informe um número de volume válido (ex.: 1, 0,5 ou 1,5).',
    };
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 9999.99) {
    return {
      ok: false,
      message: 'Informe um número de volume entre 0 e 9999,99.',
    };
  }
  return { ok: true, value: Math.round(parsed * 100) / 100 };
}

export function compareSeriesVolumes(
  a: { volumeNumber: number | null; title: string },
  b: { volumeNumber: number | null; title: string },
): number {
  const aHas = a.volumeNumber !== null;
  const bHas = b.volumeNumber !== null;
  if (aHas !== bHas) {
    return aHas ? -1 : 1;
  }
  if (a.volumeNumber !== null && b.volumeNumber !== null) {
    const diff = a.volumeNumber - b.volumeNumber;
    if (diff !== 0) return diff;
  }
  return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
}

function normalizeIsbnCompact(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9xX]/g, '').toUpperCase();
  return cleaned.length === 10 || cleaned.length === 13 ? cleaned : null;
}

export function isKnownVolumeInLibrary(
  knownVolume: Pick<SeriesKnownVolume, 'title' | 'isbn' | 'volumeNumber'>,
  seriesBooks: ReadonlyArray<{
    title: string;
    isbn: string | null;
    seriesVolume: number | null;
  }>,
): boolean {
  const knownIsbn = normalizeIsbnCompact(knownVolume.isbn);
  const knownTitle = normalizeSearchText(knownVolume.title);

  return seriesBooks.some((book) => {
    if (knownIsbn && book.isbn) {
      const bookIsbn = normalizeIsbnCompact(book.isbn);
      if (bookIsbn && bookIsbn === knownIsbn) {
        return true;
      }
    }
    if (knownTitle && normalizeSearchText(book.title) === knownTitle) {
      return true;
    }
    if (
      knownVolume.volumeNumber !== null &&
      book.seriesVolume !== null &&
      Math.abs(knownVolume.volumeNumber - book.seriesVolume) < 0.001
    ) {
      return true;
    }
    return false;
  });
}
