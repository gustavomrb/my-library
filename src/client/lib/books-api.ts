import type {
  Book,
  BookResponse,
  BootstrapResponse,
  CreateBookInput,
  DeleteBookResponse,
  UpdateBookInput,
} from '@shared/books';
import { parseErrorMessage, type ApiResult } from './api';

export async function fetchBootstrap(): Promise<ApiResult<BootstrapResponse>> {
  try {
    const res = await fetch('/api/bootstrap', {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      const message = await parseErrorMessage(res, 'Não foi possível carregar sua Biblioteca.');
      return { ok: false, message };
    }
    const data = (await res.json()) as BootstrapResponse;
    return { ok: true, data };
  } catch {
    return { ok: false, message: 'Não foi possível conectar ao servidor.' };
  }
}

export async function fetchBook(id: string): Promise<ApiResult<Book>> {
  try {
    const res = await fetch(`/api/books/${encodeURIComponent(id)}`, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      const message = await parseErrorMessage(res, 'Não foi possível carregar este Livro.');
      return { ok: false, message };
    }
    const data = (await res.json()) as BookResponse;
    return { ok: true, data: data.book };
  } catch {
    return { ok: false, message: 'Não foi possível conectar ao servidor.' };
  }
}

export async function createBook(input: CreateBookInput): Promise<ApiResult<Book>> {
  try {
    const payload: CreateBookInput = {
      ...input,
      id: input.id ?? crypto.randomUUID(),
    };
    const res = await fetch('/api/books', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const message = await parseErrorMessage(res, 'Não foi possível salvar o Livro.');
      return { ok: false, message };
    }
    const data = (await res.json()) as BookResponse;
    return { ok: true, data: data.book };
  } catch {
    return { ok: false, message: 'Não foi possível conectar ao servidor.' };
  }
}

export async function updateBook(id: string, input: UpdateBookInput): Promise<ApiResult<Book>> {
  try {
    const res = await fetch(`/api/books/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const message = await parseErrorMessage(res, 'Não foi possível atualizar o Livro.');
      return { ok: false, message };
    }
    const data = (await res.json()) as BookResponse;
    return { ok: true, data: data.book };
  } catch {
    return { ok: false, message: 'Não foi possível conectar ao servidor.' };
  }
}

export async function deleteBook(id: string): Promise<ApiResult<DeleteBookResponse>> {
  try {
    const res = await fetch(`/api/books/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      const message = await parseErrorMessage(res, 'Não foi possível excluir o Livro.');
      return { ok: false, message };
    }
    const data = (await res.json()) as DeleteBookResponse;
    return { ok: true, data };
  } catch {
    return { ok: false, message: 'Não foi possível conectar ao servidor.' };
  }
}
