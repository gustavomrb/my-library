import { z } from 'zod';
import {
  NOTE_CONTENT_MAX_LENGTH,
  NOTE_PROGRESS_REF_MAX_PAGE,
  NOTE_PROGRESS_REF_MAX_PERCENT,
  NOTE_TYPES,
  hasExclusiveNoteProgressRef,
} from './notes.js';

export const noteIdSchema = z.uuid('Identificador de Anotação inválido.');

export const noteContentSchema = z
  .string()
  .trim()
  .min(1, 'Escreva o texto da Anotação.')
  .max(
    NOTE_CONTENT_MAX_LENGTH,
    'A Anotação pode ter no máximo 10.000 caracteres.',
  );

const optionalProgressRefPageSchema = z
  .union([
    z
      .number()
      .int('A página de referência deve ser um número inteiro.')
      .min(0, 'A página de referência não pode ser negativa.')
      .max(NOTE_PROGRESS_REF_MAX_PAGE, 'A página de referência é inválida.'),
    z.null(),
  ])
  .optional();

const optionalProgressRefPercentSchema = z
  .union([
    z
      .number()
      .int('O percentual de referência deve ser um número inteiro.')
      .min(0, 'O percentual de referência deve estar entre 0 e 100.')
      .max(
        NOTE_PROGRESS_REF_MAX_PERCENT,
        'O percentual de referência deve estar entre 0 e 100.',
      ),
    z.null(),
  ])
  .optional();

const EXCLUSIVE_PROGRESS_REF_MESSAGE =
  'Informe a referência de progresso em página ou percentual, não ambos.';

export const createNoteSchema = z
  .object({
    id: noteIdSchema.optional(),
    type: z
      .enum(NOTE_TYPES, {
        error: 'Informe um tipo válido de Anotação (Pensamento ou Citação).',
      })
      .optional()
      .default('pensamento'),
    content: noteContentSchema,
    progressRefPage: optionalProgressRefPageSchema,
    progressRefPercent: optionalProgressRefPercentSchema,
    createdAt: z.iso.datetime({ offset: true }).optional(),
    updatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine(hasExclusiveNoteProgressRef, {
    message: EXCLUSIVE_PROGRESS_REF_MESSAGE,
  });

export const updateNoteSchema = z
  .object({
    type: z
      .enum(NOTE_TYPES, {
        error: 'Informe um tipo válido de Anotação (Pensamento ou Citação).',
      })
      .optional(),
    content: noteContentSchema.optional(),
    progressRefPage: optionalProgressRefPageSchema,
    progressRefPercent: optionalProgressRefPercentSchema,
    updatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine(hasExclusiveNoteProgressRef, {
    message: EXCLUSIVE_PROGRESS_REF_MESSAGE,
  });

export type CreateNoteInput = z.input<typeof createNoteSchema>;
export type UpdateNoteInput = z.input<typeof updateNoteSchema>;
