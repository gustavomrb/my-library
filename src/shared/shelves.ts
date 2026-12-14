import { z } from 'zod';

export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function normalizeShelfName(name: string): string {
  return normalizeSearchText(name);
}

export const shelfIdSchema = z.uuid('Identificador de Prateleira inválido.');

export const shelfNameSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome da Prateleira.')
  .max(80, 'O nome da Prateleira pode ter no máximo 80 caracteres.')
  .refine((value) => normalizeShelfName(value).length > 0, {
    message: 'Informe um nome válido para a Prateleira.',
  });

export const createShelfSchema = z.object({
  id: shelfIdSchema.optional(),
  name: shelfNameSchema,
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});

export const updateShelfSchema = z.object({
  name: shelfNameSchema,
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});

export const setShelfBooksSchema = z.object({
  bookIds: z
    .array(z.uuid('Identificador de Livro inválido.'))
    .transform((list) => Array.from(new Set(list))),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
});

export type CreateShelfInput = z.input<typeof createShelfSchema>;
export type UpdateShelfInput = z.input<typeof updateShelfSchema>;
export type SetShelfBooksInput = z.input<typeof setShelfBooksSchema>;

export interface Shelf {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookShelf {
  bookId: string;
  shelfId: string;
  addedAt: string;
}

export interface ShelfResponse {
  shelf: Shelf;
}

export interface DeleteShelfResponse {
  deletedId: string;
}

export interface ShelfBooksResponse {
  shelfId: string;
  bookShelves: BookShelf[];
}
