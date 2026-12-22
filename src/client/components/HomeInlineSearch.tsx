import { Plus, Search, X } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  BOOK_FORMAT_LABELS,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  type Book,
} from '@shared/books';
import { searchBooksInline } from '@shared/home';
import { FORMAT_ICONS, OWNERSHIP_ICONS, OWNERSHIP_PILL_STYLE } from '../lib/book-ui';
import { BookCover } from './BookCover';

interface HomeInlineSearchProps {
  books: Book[];
  query: string;
  onQueryChange: (next: string) => void;
}

export function HomeInlineSearch({ books, query, onQueryChange }: HomeInlineSearchProps) {
  const trimmed = query.trim();
  const { matches, totalCount } = useMemo(
    () => searchBooksInline(books, trimmed, 6),
    [books, trimmed],
  );

  return (
    <section aria-label="Busca rápida na Biblioteca" className="space-y-2.5">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          strokeWidth={2}
        />
        <input
          type="search"
          aria-label="Buscar na Biblioteca"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Buscar na Biblioteca (título, Autor, ISBN)…"
          className="soft-input !pl-10 !pr-12 md:!pr-10 !rounded-2xl"
        />
        {query.length > 0 && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={() => onQueryChange('')}
            className="w-11 h-11 md:w-8 md:h-8 rounded-full text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center absolute right-0.5 md:right-2 top-1/2 -translate-y-1/2 transition-colors cursor-pointer"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        )}
      </div>

      {trimmed.length > 0 && (
        <div
          role="region"
          aria-label="Resultados da busca rápida"
          className="soft-card rounded-[20px] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-1 md:py-2.5 bg-[var(--bg)]/60 border-b border-[var(--border)] text-[12px]">
            <h2
              aria-live="polite"
              aria-atomic="true"
              className="font-[family-name:var(--body)] font-semibold text-[var(--ink-2)] tabular-nums"
            >
              Na sua Biblioteca ({totalCount})
            </h2>
            <Link
              to={`/biblioteca?q=${encodeURIComponent(trimmed)}`}
              className="inline-flex items-center min-h-[44px] md:min-h-0 font-semibold text-[var(--accent-dark)] hover:underline"
            >
              Ver na Biblioteca
            </Link>
          </div>

          {matches.length > 0 ? (
            <ul
              aria-label="Livros encontrados na busca rápida"
              className="divide-y divide-[var(--border)]"
            >
              {matches.map((book) => {
                const OwnershipIcon = OWNERSHIP_ICONS[book.ownershipStatus];
                const ownershipLabel = OWNERSHIP_STATUS_LABELS[book.ownershipStatus];

                return (
                  <li key={book.id}>
                    <Link
                      to={`/livros/${book.id}`}
                      state={{ returnTo: '/' }}
                      className="group flex items-center gap-3 px-4 py-3 hover:bg-[var(--bg)]/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                    >
                      <div className="w-[38px] shrink-0">
                        <BookCover
                          title={book.title}
                          authors={book.authors}
                          coverUrl={book.coverUrl}
                          coverSource={book.coverSource}
                          compact
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="min-w-0">
                          <h3 className="font-display text-[14px] font-bold leading-snug text-[var(--ink)] truncate group-hover:text-[var(--accent-dark)] transition-colors">
                            {book.title}
                          </h3>
                          <p className="text-[12px] text-[var(--muted)] truncate">
                            {book.authors.join(', ')}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            data-ownership-badge={book.ownershipStatus}
                            className={[
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] font-semibold border',
                              OWNERSHIP_PILL_STYLE[book.ownershipStatus],
                            ].join(' ')}
                          >
                            <OwnershipIcon className="w-3 h-3 shrink-0" strokeWidth={2.2} />
                            <span>{ownershipLabel}</span>
                          </span>

                          {book.formats.length > 0 && (
                            <span
                              role="group"
                              className="inline-flex items-center gap-1"
                              aria-label={`Formatos: ${book.formats.map((f) => BOOK_FORMAT_LABELS[f]).join(', ')}`}
                            >
                              {book.formats.map((format) => {
                                const FormatIcon = FORMAT_ICONS[format];
                                const formatLabel = BOOK_FORMAT_LABELS[format];
                                return (
                                  <span
                                    key={format}
                                    data-format-icon={format}
                                    role="img"
                                    aria-label={formatLabel}
                                    title={formatLabel}
                                    className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)]"
                                  >
                                    <FormatIcon aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2} />
                                  </span>
                                );
                              })}
                            </span>
                          )}

                          {book.readingStatus === 'lendo' ? (
                            <span className="text-[12px] font-semibold text-[var(--accent-dark)] tabular-nums">
                              {READING_STATUS_LABELS[book.readingStatus]} · {book.progressPercent}%
                            </span>
                          ) : book.readingStatus === 'lido' ? (
                            <span className="text-[12px] font-semibold text-[var(--muted)]">
                              {READING_STATUS_LABELS[book.readingStatus]}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-4 py-5 text-center space-y-3">
              <p className="text-[14px] text-[var(--muted)]">
                Nenhum Livro encontrado com “{trimmed}”.
              </p>
              <Link
                to={`/adicionar?q=${encodeURIComponent(trimmed)}`}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors"
              >
                <Plus aria-hidden="true" className="w-4 h-4" strokeWidth={2.4} />
                <span>Adicionar “{trimmed}” à Biblioteca</span>
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
