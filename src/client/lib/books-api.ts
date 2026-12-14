import type {
  Book,
  BookResponse,
  BootstrapResponse,
  CreateBookInput,
  DeleteBookResponse,
  UpdateBookInput,
} from '@shared/books';
import { parseErrorMessage, type ApiResult } from './api';

async function requestJson<T>(
  url: string,
  init: RequestInit,
  fallbackError: string,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      credentials: 'include',
      ...init,
    });
    if (!res.ok) {
      const message = await parseErrorMessage(res, fallbackError);
      return { ok: false, message };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, message: 'Não foi possível conectar ao servidor.' };
  }
}

export async function fetchBootstrap(): Promise<ApiResult<BootstrapResponse>> {
  return requestJson<BootstrapResponse>(
    '/api/bootstrap',
    { method: 'GET' },
    'Não foi possível carregar sua Biblioteca.',
  );
}

export async function createBook(input: CreateBookInput): Promise<ApiResult<Book>> {
  const payload: CreateBookInput = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
  };
  const result = await requestJson<BookResponse>(
    '/api/books',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'Não foi possível salvar o Livro.',
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.book };
}

export async function updateBook(id: string, input: UpdateBookInput): Promise<ApiResult<Book>> {
  const result = await requestJson<BookResponse>(
    `/api/books/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Não foi possível atualizar o Livro.',
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.book };
}

export async function deleteBook(id: string): Promise<ApiResult<DeleteBookResponse>> {
  return requestJson<DeleteBookResponse>(
    `/api/books/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Não foi possível excluir o Livro.',
  );
}
