import { z } from 'zod';
import {
  ABANDONMENT_REASONS,
  BOOK_FORMATS,
  COVER_SOURCES,
  OWNERSHIP_STATUSES,
  READING_STATUSES,
  deduplicateStrings,
  parseIsoDateParts,
} from './books.js';
import { optionalExternalRatingSourceSchema } from './metadata-providers.schemas.js';
import {
  detectedKnownVolumeSchema,
  optionalSeriesVolumeSchema,
  seriesIdSchema,
} from './series.schemas.js';
import { shelfIdSchema } from './shelves.schemas.js';

function isValidIsoDate(value: string): boolean {
  return parseIsoDateParts(value) !== null;
}

function optionalNullableText(maxLength: number, maxMessage: string) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (value === null) return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine((value) => value === undefined || value === null || value.length <= maxLength, {
      message: maxMessage,
    });
}

const titleSchema = z
  .string()
  .trim()
  .min(1, 'Informe o título do Livro.')
  .max(500, 'O título pode ter no máximo 500 caracteres.');

const authorsSchema = z
  .array(z.string())
  .transform((list) => deduplicateStrings(list))
  .refine((list) => list.length >= 1, {
    message: 'Informe ao menos um Autor.',
  })
  .refine((list) => list.every((item) => item.length <= 200), {
    message: 'Cada Autor pode ter no máximo 200 caracteres.',
  });

const formatsSchema = z
  .array(z.enum(BOOK_FORMATS))
  .transform((list) => Array.from(new Set(list)));

const genresSchema = z
  .array(z.string())
  .transform((list) => deduplicateStrings(list))
  .refine((list) => list.every((item) => item.length <= 80), {
    message: 'Cada Gênero pode ter no máximo 80 caracteres.',
  });

const optionalYearSchema = z
  .union([
    z
      .number()
      .int('O ano de publicação deve ser um número inteiro.')
      .min(1, 'Informe um ano de publicação válido.')
      .max(9999, 'Informe um ano de publicação válido.'),
    z.null(),
  ])
  .optional();

const optionalTotalPagesSchema = z
  .union([
    z
      .number()
      .int('O total de páginas deve ser um número inteiro.')
      .min(1, 'O total de páginas deve ser maior que zero.')
      .max(100000, 'O total de páginas é inválido.'),
    z.null(),
  ])
  .optional();

const optionalCurrentPageSchema = z
  .union([
    z
      .number()
      .int('A página atual deve ser um número inteiro.')
      .min(0, 'A página atual não pode ser negativa.')
      .max(100000, 'A página atual é inválida.'),
    z.null(),
  ])
  .optional();

const optionalProgressPercentSchema = z
  .number()
  .int('O percentual de progresso deve ser um número inteiro.')
  .min(0, 'O percentual de progresso deve estar entre 0 e 100.')
  .max(100, 'O percentual de progresso deve estar entre 0 e 100.')
  .optional();

const optionalRatingHalfStarsSchema = z
  .union([
    z
      .number()
      .int('A pontuação em estrelas deve usar passos de 0,5 (1 a 10).')
      .min(1, 'A pontuação mínima é 0,5 estrela.')
      .max(10, 'A pontuação máxima é 5,0 estrelas.'),
    z.null(),
  ])
  .optional();

const optionalAbandonmentReasonSchema = z
  .union([
    z.enum(ABANDONMENT_REASONS, {
      error: 'Informe um Motivo de abandono válido.',
    }),
    z.null(),
  ])
  .optional();

const optionalIsoDateSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine((value) => value === undefined || value === null || isValidIsoDate(value), {
    message: 'Informe uma data válida no formato AAAA-MM-DD.',
  });

const optionalCoverUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(
    (value) =>
      value === undefined ||
      value === null ||
      value.startsWith('https://') ||
      value.startsWith('http://') ||
      value.startsWith('/'),
    {
      message: 'Informe uma URL de capa válida.',
    },
  );

const optionalExternalRatingSchema = z
  .union([
    z
      .number()
      .finite('A média externa deve ser um número válido.')
      .min(0, 'A média externa deve estar entre 0 e 5.')
      .max(5, 'A média externa deve estar entre 0 e 5.')
      .transform((value) => Math.round(value * 100) / 100),
    z.null(),
  ])
  .optional();

const optionalExternalRatingsCountSchema = z
  .union([
    z
      .number()
      .int('A contagem de avaliações externas deve ser um número inteiro.')
      .min(0, 'A contagem de avaliações externas não pode ser negativa.')
      .max(100_000_000, 'A contagem de avaliações externas é inválida.'),
    z.null(),
  ])
  .optional();

const optionalBookMetadataShape = {
  isbn: optionalNullableText(32, 'O ISBN pode ter no máximo 32 caracteres.'),
  language: optionalNullableText(60, 'O idioma pode ter no máximo 60 caracteres.'),
  publisher: optionalNullableText(200, 'A editora pode ter no máximo 200 caracteres.'),
  publishedYear: optionalYearSchema,
  totalPages: optionalTotalPagesSchema,
  synopsis: optionalNullableText(10000, 'A sinopse pode ter no máximo 10.000 caracteres.'),
  coverUrl: optionalCoverUrlSchema,
  coverSource: z.enum(COVER_SOURCES).optional(),
  externalRating: optionalExternalRatingSchema,
  externalRatingsCount: optionalExternalRatingsCountSchema,
  externalRatingSource: optionalExternalRatingSourceSchema,
  currentPage: optionalCurrentPageSchema,
  progressPercent: optionalProgressPercentSchema,
  startedAt: optionalIsoDateSchema,
  finishedAt: optionalIsoDateSchema,
  ratingHalfStars: optionalRatingHalfStarsSchema,
  impressionText: optionalNullableText(10000, 'A impressão geral pode ter no máximo 10.000 caracteres.'),
  isFavorite: z.boolean().optional(),
  abandonmentReason: optionalAbandonmentReasonSchema,
  abandonmentNote: optionalNullableText(500, 'A nota de abandono pode ter no máximo 500 caracteres.'),
  shelfIds: z
    .array(shelfIdSchema)
    .transform((list) => Array.from(new Set(list)))
    .optional(),
  seriesId: z.union([seriesIdSchema, z.null()]).optional(),
  seriesName: optionalNullableText(150, 'O nome da Série pode ter no máximo 150 caracteres.'),
  seriesVolume: optionalSeriesVolumeSchema,
  seriesKnownVolumes: z.array(detectedKnownVolumeSchema).max(50).optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
};

export const bookIdSchema = z.uuid('Identificador de Livro inválido.');

export const createBookSchema = z.object({
  id: bookIdSchema.optional(),
  title: titleSchema,
  authors: authorsSchema,
  ownershipStatus: z.enum(OWNERSHIP_STATUSES).optional().default('no_acervo'),
  readingStatus: z.enum(READING_STATUSES).optional().default('nao_iniciado'),
  formats: formatsSchema.optional().default([]),
  genres: genresSchema.optional().default([]),
  ...optionalBookMetadataShape,
});

export const updateBookSchema = z.object({
  title: titleSchema.optional(),
  authors: authorsSchema.optional(),
  ownershipStatus: z.enum(OWNERSHIP_STATUSES).optional(),
  readingStatus: z.enum(READING_STATUSES).optional(),
  formats: formatsSchema.optional(),
  genres: genresSchema.optional(),
  ...optionalBookMetadataShape,
});

export type CreateBookInput = z.input<typeof createBookSchema>;
export type UpdateBookInput = z.input<typeof updateBookSchema>;
