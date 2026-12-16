import type {
  CreateNoteInput,
  DeleteNoteResponse,
  Note,
  UpdateNoteInput,
} from '@shared/notes';
import type { ApiResult } from './api';
import {
  createBookNoteOfflineFirst,
  deleteNoteOfflineFirst,
  updateNoteOfflineFirst,
} from './offline-store';

export async function createBookNote(
  bookId: string,
  input: CreateNoteInput,
): Promise<ApiResult<Note>> {
  return createBookNoteOfflineFirst(bookId, input);
}

export async function updateNote(
  id: string,
  input: UpdateNoteInput,
): Promise<ApiResult<Note>> {
  return updateNoteOfflineFirst(id, input);
}

export async function deleteNote(id: string): Promise<ApiResult<DeleteNoteResponse>> {
  return deleteNoteOfflineFirst(id);
}
