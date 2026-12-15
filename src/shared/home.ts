import type { Book } from './books.js';
import { matchesBookSearch, sortLibraryBooks } from './library-query.js';
import type { Note } from './notes.js';
import type { Shelf } from './shelves.js';

export type HomeViewState = 'first_use' | 'reading' | 'between_reads';

export interface HomeInlineSearchResult {
  matches: Book[];
  totalCount: number;
}

export interface HomeShortcutCounts {
  acervoCount: number;
  desejosCount: number;
  shelvesCount: number;
}

export function getReadingBooks(books: Book[]): Book[] {
  return books
    .filter((book) => book.readingStatus === 'lendo')
    .sort((a, b) => {
      const byUpdated = b.updatedAt.localeCompare(a.updatedAt);
      if (byUpdated !== 0) return byUpdated;
      return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
    });
}

export function getHomeViewState(books: Book[]): HomeViewState {
  if (books.length === 0) return 'first_use';
  return books.some((book) => book.readingStatus === 'lendo') ? 'reading' : 'between_reads';
}

export function getRecentBooks(books: Book[], limit = 10): Book[] {
  return sortLibraryBooks(books, 'recent_added').slice(0, limit);
}

export function searchBooksInline(
  books: Book[],
  query: string,
  limit = 6,
  seriesNameById?: Map<string, string>,
): HomeInlineSearchResult {
  const trimmed = query.trim();
  if (!trimmed) {
    return { matches: [], totalCount: 0 };
  }

  const matched = sortLibraryBooks(
    books.filter((book) => matchesBookSearch(book, trimmed, seriesNameById)),
    'recent_added',
  );

  return {
    matches: matched.slice(0, limit),
    totalCount: matched.length,
  };
}

export function countNotesByBookId(notes: Note[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const note of notes) {
    counts.set(note.bookId, (counts.get(note.bookId) ?? 0) + 1);
  }
  return counts;
}

export function getHomeShortcutCounts(books: Book[], shelves: Shelf[]): HomeShortcutCounts {
  let acervoCount = 0;
  let desejosCount = 0;

  for (const book of books) {
    if (book.ownershipStatus === 'no_acervo') {
      acervoCount += 1;
    } else if (book.ownershipStatus === 'lista_de_desejos') {
      desejosCount += 1;
    }
  }

  return {
    acervoCount,
    desejosCount,
    shelvesCount: shelves.length,
  };
}
