import type {
  Book,
  BootstrapResponse,
  CreateBookInput,
  DeleteBookResponse,
  UpdateBookInput,
} from '@shared/books';
import type {
  BookIsbnResponse,
  BookSearchResponse,
  BookSynopsisRequest,
  BookSynopsisResponse,
  SearchLangFilter,
} from '@shared/metadata';
import { requestJson, type ApiResult } from './api';
import {
  createBookOfflineFirst,
  deleteBookOfflineFirst,
  isAppOnline,
  rehydrateFromServer,
  updateBookOfflineFirst,
} from './offline-store';

export async function fetchBootstrap(): Promise<ApiResult<BootstrapResponse>> {
  return rehydrateFromServer();
}

export async function createBook(input: CreateBookInput): Promise<ApiResult<Book>> {
  return createBookOfflineFirst(input);
}

export async function updateBook(id: string, input: UpdateBookInput): Promise<ApiResult<Book>> {
  return updateBookOfflineFirst(id, input);
}

export async function deleteBook(id: string): Promise<ApiResult<DeleteBookResponse>> {
  return deleteBookOfflineFirst(id);
}

export async function searchExternalBooks(
  query: string,
  lang: SearchLangFilter = 'pt',
): Promise<ApiResult<BookSearchResponse>> {
  if (!isAppOnline()) {
    return {
      ok: false,
      message:
        'A busca externa precisa de conexão com a internet. Você ainda pode cadastrar este Livro manualmente.',
    };
  }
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
  if (!isAppOnline()) {
    return {
      ok: false,
      message:
        'Sem conexão para consultar o ISBN nas bases externas. Você pode cadastrar manualmente com o ISBN já preenchido.',
    };
  }
  return requestJson<BookIsbnResponse>(
    `/api/books/isbn/${encodeURIComponent(isbn.trim())}`,
    { method: 'GET' },
    'Não foi possível consultar o ISBN nas bases externas no momento.',
  );
}

export async function resolveExternalBookSynopsis(
  input: BookSynopsisRequest,
): Promise<ApiResult<BookSynopsisResponse>> {
  if (!isAppOnline()) {
    return {
      ok: false,
      message: 'Sem conexão para buscar a sinopse em português.',
    };
  }
  return requestJson<BookSynopsisResponse>(
    '/api/books/synopsis',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    'Não foi possível buscar a sinopse em português no momento.',
  );
}
