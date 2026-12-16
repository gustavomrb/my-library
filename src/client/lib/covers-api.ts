import type { Book, BookResponse } from '@shared/books';
import type { BookCoversResponse } from '@shared/covers';
import { requestJson, type ApiResult } from './api';
import {
  isAppOnline,
  updateBookOfflineFirst,
  updateCachedBook,
} from './offline-store';

export async function searchExternalCovers(
  query: string,
): Promise<ApiResult<BookCoversResponse>> {
  if (!isAppOnline()) {
    return {
      ok: false,
      message:
        'A busca de capas externas precisa de conexão com a internet. Você ainda pode usar a capa tipográfica.',
    };
  }
  const params = new URLSearchParams({ q: query.trim() });
  return requestJson<BookCoversResponse>(
    `/api/books/covers?${params.toString()}`,
    { method: 'GET' },
    'Não foi possível buscar capas externas no momento.',
  );
}

export async function uploadBookCover(
  bookId: string,
  file: Blob,
  filename = 'capa.webp',
): Promise<ApiResult<Book>> {
  if (!isAppOnline()) {
    return {
      ok: false,
      message:
        'O envio de imagem de capa precisa de conexão com a internet. Você ainda pode usar a capa tipográfica.',
    };
  }
  const formData = new FormData();
  formData.append('bookId', bookId);
  formData.append('file', file, filename);

  const result = await requestJson<BookResponse>(
    '/api/covers/upload',
    {
      method: 'POST',
      body: formData,
    },
    'Não foi possível enviar a imagem da capa.',
  );
  if (!result.ok) return result;
  await updateCachedBook(result.data.book);
  return { ok: true, data: result.data.book };
}

export async function deleteBookCover(bookId: string): Promise<ApiResult<Book>> {
  if (!isAppOnline()) {
    return updateBookOfflineFirst(bookId, {
      coverUrl: null,
      coverSource: 'typographic',
    });
  }
  const result = await requestJson<BookResponse>(
    `/api/covers/${encodeURIComponent(bookId)}`,
    { method: 'DELETE' },
    'Não foi possível voltar para a capa tipográfica.',
  );
  if (!result.ok) return result;
  await updateCachedBook(result.data.book);
  return { ok: true, data: result.data.book };
}
