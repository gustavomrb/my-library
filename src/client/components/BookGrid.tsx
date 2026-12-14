import { Link } from 'react-router-dom';
import type { Book } from '@shared/books';
import { BookCover } from './BookCover';

interface BookGridProps {
  books: Book[];
  ariaLabel: string;
}

export function BookGrid({ books, ariaLabel }: BookGridProps) {
  return (
    <ul
      aria-label={ariaLabel}
      className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5"
    >
      {books.map((book) => (
        <li key={book.id}>
          <Link
            to={`/livros/${book.id}`}
            className="group block space-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-2xl"
          >
            <div className="transition-transform duration-150 group-hover:-translate-y-0.5">
              <BookCover
                title={book.title}
                authors={book.authors}
                coverUrl={book.coverUrl}
                coverSource={book.coverSource}
              />
            </div>

            <div className="space-y-0.5 px-0.5">
              <h2 className="font-display text-[13px] sm:text-[13.5px] font-bold leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--accent-dark)] transition-colors">
                {book.title}
              </h2>
              <p className="text-[11.5px] sm:text-[12px] text-[var(--muted)] line-clamp-1">
                {book.authors.join(', ')}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
