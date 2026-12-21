import { z } from 'zod';
import { SEARCH_LANG_FILTERS } from './metadata.js';
import { optionalExternalRatingSourceSchema } from './metadata-providers.schemas.js';

export { optionalExternalRatingSourceSchema };

export const bookSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Informe um título, Autor ou ISBN para buscar.')
    .max(200, 'O termo de busca pode ter no máximo 200 caracteres.'),
  lang: z.enum(SEARCH_LANG_FILTERS).default('pt'),
});

export const bookSynopsisRequestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Informe o título do Livro.')
    .max(300, 'O título pode ter no máximo 300 caracteres.'),
  authors: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  isbn: z.string().trim().max(40).nullable().optional(),
  synopsis: z.string().max(10_000).nullable().optional(),
});

export type BookSynopsisRequest = z.infer<typeof bookSynopsisRequestSchema>;
