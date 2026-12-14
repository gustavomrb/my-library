import type {
  CreateShelfInput,
  DeleteShelfResponse,
  Shelf,
  ShelfBooksResponse,
  ShelfResponse,
  UpdateShelfInput,
} from '@shared/shelves';
import { requestJson, type ApiResult } from './api';

export async function createShelf(input: CreateShelfInput): Promise<ApiResult<Shelf>> {
  const payload: CreateShelfInput = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
  };
  const result = await requestJson<ShelfResponse>(
    '/api/shelves',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'Não foi possível criar a Prateleira.',
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.shelf };
}

export async function updateShelf(
  id: string,
  input: UpdateShelfInput,
): Promise<ApiResult<Shelf>> {
  const result = await requestJson<ShelfResponse>(
    `/api/shelves/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Não foi possível renomear a Prateleira.',
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.shelf };
}

export async function deleteShelf(id: string): Promise<ApiResult<DeleteShelfResponse>> {
  return requestJson<DeleteShelfResponse>(
    `/api/shelves/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Não foi possível excluir a Prateleira.',
  );
}

export async function setShelfBooks(
  shelfId: string,
  bookIds: string[],
): Promise<ApiResult<ShelfBooksResponse>> {
  return requestJson<ShelfBooksResponse>(
    `/api/shelves/${encodeURIComponent(shelfId)}/books`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bookIds }),
    },
    'Não foi possível atualizar os Livros da Prateleira.',
  );
}
