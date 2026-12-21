import { z } from 'zod';

export const bookCoversQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Informe um título, Autor ou ISBN para buscar capas.')
    .max(200, 'O termo de busca pode ter no máximo 200 caracteres.'),
});
