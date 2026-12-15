import type {
  CreateNoteInput,
  DeleteNoteResponse,
  Note,
  NoteResponse,
  UpdateNoteInput,
} from '@shared/notes';
import { requestJson, type ApiResult } from './api';

export async function createBookNote(
  bookId: string,
  input: CreateNoteInput,
): Promise<ApiResult<Note>> {
  const payload: CreateNoteInput = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
  };
  const result = await requestJson<NoteResponse>(
    `/api/books/${encodeURIComponent(bookId)}/notes`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'Não foi possível salvar a Anotação.',
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.note };
}

export async function updateNote(
  id: string,
  input: UpdateNoteInput,
): Promise<ApiResult<Note>> {
  const result = await requestJson<NoteResponse>(
    `/api/notes/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Não foi possível atualizar a Anotação.',
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.note };
}

export async function deleteNote(id: string): Promise<ApiResult<DeleteNoteResponse>> {
  return requestJson<DeleteNoteResponse>(
    `/api/notes/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Não foi possível excluir a Anotação.',
  );
}
