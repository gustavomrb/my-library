import { z } from 'zod';
import type { ReadingStatus } from './books.js';

export const NOTE_TYPES = ['pensamento', 'citacao'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  pensamento: 'Pensamento',
  citacao: 'Citação',
};

export type NoteFilter = 'todas' | NoteType;

export const noteIdSchema = z.uuid('Identificador de Anotação inválido.');

export const noteContentSchema = z
  .string()
  .trim()
  .min(1, 'Escreva o texto da Anotação.')
  .max(10000, 'A Anotação pode ter no máximo 10.000 caracteres.');

const optionalProgressRefPageSchema = z
  .union([
    z
      .number()
      .int('A página de referência deve ser um número inteiro.')
      .min(0, 'A página de referência não pode ser negativa.')
      .max(100000, 'A página de referência é inválida.'),
    z.null(),
  ])
  .optional();

const optionalProgressRefPercentSchema = z
  .union([
    z
      .number()
      .int('O percentual de referência deve ser um número inteiro.')
      .min(0, 'O percentual de referência deve estar entre 0 e 100.')
      .max(100, 'O percentual de referência deve estar entre 0 e 100.'),
    z.null(),
  ])
  .optional();

function hasExclusiveProgressRef(data: {
  progressRefPage?: number | null;
  progressRefPercent?: number | null;
}): boolean {
  return !(
    data.progressRefPage !== undefined &&
    data.progressRefPage !== null &&
    data.progressRefPercent !== undefined &&
    data.progressRefPercent !== null
  );
}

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
  .refine(hasExclusiveProgressRef, { message: EXCLUSIVE_PROGRESS_REF_MESSAGE });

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
  .refine(hasExclusiveProgressRef, { message: EXCLUSIVE_PROGRESS_REF_MESSAGE });

export type CreateNoteInput = z.input<typeof createNoteSchema>;
export type UpdateNoteInput = z.input<typeof updateNoteSchema>;

export interface Note {
  id: string;
  bookId: string;
  type: NoteType;
  content: string;
  progressRefPage: number | null;
  progressRefPercent: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteResponse {
  note: Note;
}

export interface DeleteNoteResponse {
  deletedId: string;
}

export interface InitialNoteProgressRef {
  mode: 'page' | 'percent';
  value: string;
  prefilled: boolean;
}

export function getDefaultNoteProgressRefMode(totalPages: number | null): 'page' | 'percent' {
  return totalPages !== null && totalPages > 0 ? 'page' : 'percent';
}

export function getInitialNoteProgressRef(book: {
  readingStatus: ReadingStatus;
  totalPages: number | null;
  currentPage: number | null;
  progressPercent: number;
}): InitialNoteProgressRef {
  const defaultMode = getDefaultNoteProgressRefMode(book.totalPages);

  if (book.readingStatus !== 'lendo') {
    return { mode: defaultMode, value: '', prefilled: false };
  }

  if (book.currentPage !== null && book.currentPage > 0) {
    return { mode: 'page', value: String(book.currentPage), prefilled: true };
  }

  if (book.progressPercent > 0) {
    return { mode: 'percent', value: String(book.progressPercent), prefilled: true };
  }

  return { mode: defaultMode, value: '', prefilled: false };
}

export function formatNoteProgressRef(note: {
  progressRefPage: number | null;
  progressRefPercent: number | null;
}): string | null {
  if (note.progressRefPage !== null) {
    return `p. ${note.progressRefPage}`;
  }
  if (note.progressRefPercent !== null) {
    return `${note.progressRefPercent}%`;
  }
  return null;
}

export function sortNotesNewestFirst(items: Note[]): Note[] {
  return [...items].sort((a, b) => {
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });
}
