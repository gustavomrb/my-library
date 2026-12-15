import type { Shelf } from '@shared/shelves';

export { matchesBookSearch } from '@shared/library-query';

export function formatBookCount(count: number): string {
  return count === 1 ? '1 Livro' : `${count} Livros`;
}

export function insertShelfSorted(shelves: Shelf[], shelf: Shelf): Shelf[] {
  return [...shelves, shelf].sort((a, b) =>
    a.normalizedName.localeCompare(b.normalizedName),
  );
}
