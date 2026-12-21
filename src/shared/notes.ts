import type { ReadingStatus } from './books.js';
import type { CreateNoteInput, UpdateNoteInput } from './notes.schemas.js';

export type { CreateNoteInput, UpdateNoteInput };

export const NOTE_TYPES = ['pensamento', 'citacao'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  pensamento: 'Pensamento',
  citacao: 'Citação',
};

export const NOTE_CONTENT_MAX_LENGTH = 10000;
export const NOTE_PROGRESS_REF_MAX_PAGE = 100000;
export const NOTE_PROGRESS_REF_MAX_PERCENT = 100;

export type NoteFilter = 'todas' | NoteType;

export function hasExclusiveNoteProgressRef(data: {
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

export interface ValidatedNoteDraft {
  type: NoteType;
  content: string;
  progressRefPage: number | null;
  progressRefPercent: number | null;
}

export function validateNoteDraft(input: {
  type: NoteType;
  content: string;
  progressRefPage: number | null;
  progressRefPercent: number | null;
}): { ok: true; data: ValidatedNoteDraft } | { ok: false; message: string } {
  const trimmedContent = input.content.trim();
  if (trimmedContent.length === 0) {
    return { ok: false, message: 'Escreva o texto da Anotação.' };
  }
  if (trimmedContent.length > NOTE_CONTENT_MAX_LENGTH) {
    return { ok: false, message: 'A Anotação pode ter no máximo 10.000 caracteres.' };
  }
  if (!hasExclusiveNoteProgressRef(input)) {
    return {
      ok: false,
      message: 'Informe a referência de progresso em página ou percentual, não ambos.',
    };
  }
  if (input.progressRefPage !== null) {
    if (!Number.isInteger(input.progressRefPage)) {
      return { ok: false, message: 'A página de referência deve ser um número inteiro.' };
    }
    if (input.progressRefPage < 0) {
      return { ok: false, message: 'A página de referência não pode ser negativa.' };
    }
    if (input.progressRefPage > NOTE_PROGRESS_REF_MAX_PAGE) {
      return { ok: false, message: 'A página de referência é inválida.' };
    }
  }
  if (input.progressRefPercent !== null) {
    if (!Number.isInteger(input.progressRefPercent)) {
      return { ok: false, message: 'O percentual de referência deve ser um número inteiro.' };
    }
    if (input.progressRefPercent < 0 || input.progressRefPercent > NOTE_PROGRESS_REF_MAX_PERCENT) {
      return { ok: false, message: 'O percentual de referência deve estar entre 0 e 100.' };
    }
  }
  return {
    ok: true,
    data: {
      type: input.type,
      content: trimmedContent,
      progressRefPage: input.progressRefPage,
      progressRefPercent: input.progressRefPercent,
    },
  };
}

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
