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
  BookWorkEditionsResponse,
  MetadataProvider,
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

const workEditionsCache = new Map<string, BookWorkEditionsResponse>();
const isbnLookupCache = new Map<string, BookIsbnResponse>();

function buildWorkEditionsCacheKey(provider: MetadataProvider, workId: string): string {
  return `${provider}:${workId}`;
}

export function clearEditionsSessionCache(): void {
  workEditionsCache.clear();
  isbnLookupCache.clear();
}

export type WorkEditionsErrorKind = 'rate_limited' | 'offline' | 'network' | 'request_failed';

export type FetchWorkEditionsResult =
  | { ok: true; data: BookWorkEditionsResponse }
  | { ok: false; kind: WorkEditionsErrorKind; message: string; status?: number };

export async function fetchWorkEditions(
  provider: MetadataProvider,
  workId: string,
  lang: SearchLangFilter = 'pt',
): Promise<FetchWorkEditionsResult> {
  const cacheKey = buildWorkEditionsCacheKey(provider, workId);
  const cached = workEditionsCache.get(cacheKey);
  if (cached) {
    return { ok: true, data: cached };
  }

  if (!isAppOnline()) {
    return {
      ok: false,
      kind: 'offline',
      status: 0,
      message: 'Você está sem conexão. Exibindo a Edição recomendada já carregada.',
    };
  }

  const params = new URLSearchParams({ lang });
  const result = await requestJson<BookWorkEditionsResponse>(
    `/api/books/works/${encodeURIComponent(provider)}/${encodeURIComponent(workId)}/editions?${params.toString()}`,
    { method: 'GET' },
    'Não foi possível carregar as Edições desta Obra no momento.',
  );
  if (result.ok) {
    workEditionsCache.set(cacheKey, result.data);
    return result;
  }

  if (result.status === 429) {
    return {
      ok: false,
      kind: 'rate_limited',
      status: 429,
      message:
        'Limite de consultas da Hardcover atingido temporariamente. Exibindo a Edição recomendada já carregada.',
    };
  }

  if (result.status === 0) {
    return {
      ok: false,
      kind: 'network',
      status: 0,
      message:
        'Erro de rede ao consultar a Hardcover. Exibindo a Edição recomendada já carregada.',
    };
  }

  return {
    ok: false,
    kind: 'request_failed',
    status: result.status,
    message:
      'Não foi possível carregar as outras Edições da Hardcover no momento. Exibindo a Edição recomendada já carregada.',
  };
}

export async function searchExternalBooks(
  query: string,
  lang: SearchLangFilter = 'pt',
): Promise<ApiResult<BookSearchResponse>> {
  if (!isAppOnline()) {
    return {
      ok: false,
      status: 0,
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
  lang: SearchLangFilter = 'pt',
): Promise<ApiResult<BookIsbnResponse>> {
  const cacheKey = isbn.trim().replace(/[\s.-]/g, '').toUpperCase();
  const cached = isbnLookupCache.get(cacheKey);
  if (cached) {
    return { ok: true, data: cached };
  }

  if (!isAppOnline()) {
    return {
      ok: false,
      status: 0,
      message:
        'Sem conexão para consultar o ISBN nas bases externas. Você pode cadastrar manualmente com o ISBN já preenchido.',
    };
  }
  const params = new URLSearchParams({ lang });
  const result = await requestJson<BookIsbnResponse>(
    `/api/books/isbn/${encodeURIComponent(isbn.trim())}?${params.toString()}`,
    { method: 'GET' },
    'Não foi possível consultar o ISBN nas bases externas no momento.',
  );
  if (result.ok && result.data.work !== null) {
    isbnLookupCache.set(result.data.isbn, result.data);
    isbnLookupCache.set(cacheKey, result.data);
  }
  return result;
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
