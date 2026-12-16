import type {
  CreateShelfInput,
  DeleteShelfResponse,
  Shelf,
  ShelfBooksResponse,
  UpdateShelfInput,
} from '@shared/shelves';
import type { ApiResult } from './api';
import {
  createShelfOfflineFirst,
  deleteShelfOfflineFirst,
  setShelfBooksOfflineFirst,
  updateShelfOfflineFirst,
} from './offline-store';

export async function createShelf(input: CreateShelfInput): Promise<ApiResult<Shelf>> {
  return createShelfOfflineFirst(input);
}

export async function updateShelf(
  id: string,
  input: UpdateShelfInput,
): Promise<ApiResult<Shelf>> {
  return updateShelfOfflineFirst(id, input);
}

export async function deleteShelf(id: string): Promise<ApiResult<DeleteShelfResponse>> {
  return deleteShelfOfflineFirst(id);
}

export async function setShelfBooks(
  shelfId: string,
  bookIds: string[],
): Promise<ApiResult<ShelfBooksResponse>> {
  return setShelfBooksOfflineFirst(shelfId, bookIds);
}
