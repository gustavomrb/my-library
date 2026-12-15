import type {
  Book,
  BookResponse,
  BootstrapResponse,
  CreateBookInput,
  DeleteBookResponse,
  UpdateBookInput,
} from '@shared/books';
import type {
  BookIsbnResponse,
  BookSearchResponse,
  SearchLangFilter,
} from '@shared/metadata';
import { requestJson, type ApiResult } from './api';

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

export async function searchExternalBooks(
  query: string,
  lang: SearchLangFilter = 'pt',
): Promise<ApiResult<BookSearchResponse>> {
  const params = new URLSearchParams({ q: query.trim(), lang });
  return requestJson<BookSearchResponse>(
    `/api/books/search?${params.toString()}`,
    { method: 'GET' },
    'Não foi possível consultar as bases externas no momento.',
  );
}

export async function lookupExternalBookByIsbn(
  isbn: string,
): Promise<ApiResult<BookIsbnResponse>> {
  return requestJson<BookIsbnResponse>(
    `/api/books/isbn/${encodeURIComponent(isbn.trim())}`,
    { method: 'GET' },
    'Não foi possível consultar o ISBN nas bases externas no momento.',
  );
}
