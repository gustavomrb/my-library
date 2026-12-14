import type { Book } from '@shared/books';
import type { Shelf } from '@shared/shelves';
import { normalizeSearchText } from '@shared/text';

export function formatBookCount(count: number): string {
  return count === 1 ? '1 Livro' : `${count} Livros`;
}

export function matchesBookSearch(book: Book, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;
  const haystack = normalizeSearchText(`${book.title} ${book.authors.join(' ')}`);
  return haystack.includes(normalizedQuery);
}

export function insertShelfSorted(shelves: Shelf[], shelf: Shelf): Shelf[] {
  return [...shelves, shelf].sort((a, b) =>
    a.normalizedName.localeCompare(b.normalizedName),
  );
}
