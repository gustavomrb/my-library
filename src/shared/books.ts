import { z } from 'zod';

export const OWNERSHIP_STATUSES = ['no_acervo', 'lista_de_desejos', 'nao_possuo'] as const;
export type OwnershipStatus = (typeof OWNERSHIP_STATUSES)[number];

export const OWNERSHIP_STATUS_LABELS: Record<OwnershipStatus, string> = {
  no_acervo: 'No acervo',
  lista_de_desejos: 'Lista de desejos',
  nao_possuo: 'Não possuo',
};

export const READING_STATUSES = [
  'nao_iniciado',
  'lendo',
  'pausado',
  'lido',
  'abandonado',
] as const;
export type ReadingStatus = (typeof READING_STATUSES)[number];

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  nao_iniciado: 'Não iniciado',
  lendo: 'Lendo',
  pausado: 'Pausado',
  lido: 'Lido',
  abandonado: 'Abandonado',
};

export const BOOK_FORMATS = ['fisico', 'ebook', 'audiobook'] as const;
export type BookFormat = (typeof BOOK_FORMATS)[number];

export const BOOK_FORMAT_LABELS: Record<BookFormat, string> = {
  fisico: 'Físico',
  ebook: 'E-book',
  audiobook: 'Audiobook',
};

export const COVER_SOURCES = ['typographic', 'external', 'upload'] as const;
export type CoverSource = (typeof COVER_SOURCES)[number];

export const BASE_GENRES = [
  'Romance',
  'Fantasia',
  'Ficção científica',
  'Suspense e Mistério',
  'Terror',
  'Ficção literária',
  'Clássico',
  'Jovem adulto (YA)',
  'Infantojuvenil',
  'Contos e Crônicas',
  'Poesia',
  'Biografia e Memórias',
  'História',
  'Autoajuda',
  'Psicologia',
  'Negócios e Finanças',
  'Ciência e Sociedade',
  'Quadrinhos e Mangás',
] as const;

function deduplicateStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase('pt-BR');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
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

export const bookIdSchema = z.uuid('Identificador de Livro inválido.');

export const createBookSchema = z.object({
  id: bookIdSchema.optional(),
  title: z
    .string()
    .trim()
    .min(1, 'Informe o título do Livro.')
    .max(500, 'O título pode ter no máximo 500 caracteres.'),
  authors: authorsSchema,
  ownershipStatus: z.enum(OWNERSHIP_STATUSES).optional().default('no_acervo'),
  readingStatus: z.enum(READING_STATUSES).optional().default('nao_iniciado'),
  formats: formatsSchema.optional().default([]),
  genres: genresSchema.optional().default([]),
  isbn: optionalNullableText(32, 'O ISBN pode ter no máximo 32 caracteres.'),
  language: optionalNullableText(60, 'O idioma pode ter no máximo 60 caracteres.'),
  publisher: optionalNullableText(200, 'A editora pode ter no máximo 200 caracteres.'),
  publishedYear: optionalYearSchema,
  totalPages: optionalTotalPagesSchema,
  synopsis: optionalNullableText(10000, 'A sinopse pode ter no máximo 10.000 caracteres.'),
  coverUrl: optionalCoverUrlSchema,
  coverSource: z.enum(COVER_SOURCES).optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});

export const updateBookSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Informe o título do Livro.')
    .max(500, 'O título pode ter no máximo 500 caracteres.')
    .optional(),
  authors: authorsSchema.optional(),
  ownershipStatus: z.enum(OWNERSHIP_STATUSES).optional(),
  readingStatus: z.enum(READING_STATUSES).optional(),
  formats: formatsSchema.optional(),
  genres: genresSchema.optional(),
  isbn: optionalNullableText(32, 'O ISBN pode ter no máximo 32 caracteres.'),
  language: optionalNullableText(60, 'O idioma pode ter no máximo 60 caracteres.'),
  publisher: optionalNullableText(200, 'A editora pode ter no máximo 200 caracteres.'),
  publishedYear: optionalYearSchema,
  totalPages: optionalTotalPagesSchema,
  synopsis: optionalNullableText(10000, 'A sinopse pode ter no máximo 10.000 caracteres.'),
  coverUrl: optionalCoverUrlSchema,
  coverSource: z.enum(COVER_SOURCES).optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});

export type CreateBookInput = z.input<typeof createBookSchema>;
export type UpdateBookInput = z.input<typeof updateBookSchema>;

export interface Book {
  id: string;
  title: string;
  authors: string[];
  isbn: string | null;
  language: string | null;
  publisher: string | null;
  publishedYear: number | null;
  totalPages: number | null;
  synopsis: string | null;
  formats: BookFormat[];
  genres: string[];
  coverUrl: string | null;
  coverSource: CoverSource;
  externalRating: number | null;
  externalRatingsCount: number | null;
  ownershipStatus: OwnershipStatus;
  readingStatus: ReadingStatus;
  currentPage: number | null;
  progressPercent: number;
  startedAt: string | null;
  finishedAt: string | null;
  ratingHalfStars: number | null;
  impressionText: string | null;
  isFavorite: boolean;
  abandonmentReason: string | null;
  abandonmentNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookResponse {
  book: Book;
}

export interface BootstrapResponse {
  books: Book[];
  syncedAt: string;
}

export interface DeleteBookResponse {
  deletedId: string;
}
