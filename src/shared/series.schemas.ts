import { z } from 'zod';
import { METADATA_PROVIDERS } from './metadata-providers.js';
import { normalizeSeriesName } from './series.js';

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
  externalProvider: z
    .union([z.enum(METADATA_PROVIDERS), z.null()])
    .optional()
    .default(null),
  externalWorkId: z
    .union([z.string().trim().min(1).max(200), z.null()])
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
  externalWorkId: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => {
      if (value === undefined || value === null) return null;
      const trimmed = value.trim();
      return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : null;
    }),
});

export const renameSeriesSchema = z.object({
  name: seriesNameSchema,
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});

export type DetectSeriesInput = z.input<typeof detectSeriesSchema>;
export type RenameSeriesInput = z.input<typeof renameSeriesSchema>;
export type DetectedKnownVolume = z.infer<typeof detectedKnownVolumeSchema>;
