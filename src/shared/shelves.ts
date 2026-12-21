import type {
  CreateShelfInput,
  SetShelfBooksInput,
  UpdateShelfInput,
} from './shelves.schemas.js';
import { normalizeSearchText } from './text.js';

export type { CreateShelfInput, SetShelfBooksInput, UpdateShelfInput };

export const normalizeShelfName = normalizeSearchText;

export interface Shelf {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookShelf {
  bookId: string;
  shelfId: string;
  addedAt: string;
}

export interface ShelfResponse {
  shelf: Shelf;
}

export interface DeleteShelfResponse {
  deletedId: string;
}

export interface ShelfBooksResponse {
  shelfId: string;
  bookShelves: BookShelf[];
}
