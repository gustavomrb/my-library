import { clamp, type Book } from './books.js';

export interface PagesReadSummary {
  pagesRead: number;
  inProgressRemainingPages: number;
  totalScalePages: number;
  unreadPages: number;
  excludedBooks: Book[];
}

export function summarizePagesRead(books: Book[]): PagesReadSummary {
  let pagesRead = 0;
  let inProgressRemainingPages = 0;
  let totalScalePages = 0;
  const excludedBooks: Book[] = [];

  for (const book of books) {
    const inScope =
      book.ownershipStatus === 'no_acervo' || book.readingStatus !== 'nao_iniciado';
    if (!inScope) continue;

    if (!book.totalPages || book.totalPages <= 0) {
      excludedBooks.push(book);
      continue;
    }

    totalScalePages += book.totalPages;

    if (book.readingStatus === 'lido') {
      pagesRead += book.totalPages;
    } else if (book.readingStatus === 'lendo' || book.readingStatus === 'pausado') {
      const read = clamp(book.currentPage ?? 0, 0, book.totalPages);
      pagesRead += read;
      inProgressRemainingPages += book.totalPages - read;
    } else if (book.readingStatus === 'abandonado') {
      pagesRead += clamp(book.currentPage ?? 0, 0, book.totalPages);
    }
  }

  const unreadPages = Math.max(0, totalScalePages - pagesRead - inProgressRemainingPages);

  return {
    pagesRead,
    inProgressRemainingPages,
    totalScalePages,
    unreadPages,
    excludedBooks,
  };
}
