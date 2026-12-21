import { z } from 'zod';
import { RECOMMENDATION_ITEM_STATUSES } from './recommendations.js';

export const dismissRecommendationSchema = z.object({
  itemId: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1, 'Informe o título da Recomendação.').max(300),
  authors: z
    .array(z.string().trim().min(1).max(200))
    .min(1, 'Informe ao menos um Autor.')
    .max(20),
  isbn: z.union([z.string().trim().max(32), z.null()]).optional(),
});

export type DismissRecommendationInput = z.input<typeof dismissRecommendationSchema>;

export const updateRecommendationItemSchema = z.object({
  status: z.enum(RECOMMENDATION_ITEM_STATUSES, {
    error: 'Informe um estado válido para a Recomendação.',
  }),
  savedBookId: z.union([z.string().uuid('ID do Livro inválido.'), z.null()]).optional(),
});

export type UpdateRecommendationItemInput = z.input<typeof updateRecommendationItemSchema>;
