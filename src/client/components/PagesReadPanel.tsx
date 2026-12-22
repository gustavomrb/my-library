import { ChevronDown, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Book } from '@shared/books';
import { summarizePagesRead } from '@shared/pages-read';

interface PagesReadPanelProps {
  books: Book[];
  returnTo?: string;
}

function formatNumber(value: number): string {
  return value.toLocaleString('pt-BR');
}

export function PagesReadPanel({ books, returnTo }: PagesReadPanelProps) {
  const [excludedOpen, setExcludedOpen] = useState(false);
  const summary = useMemo(() => summarizePagesRead(books), [books]);

  if (summary.totalMeasuredPages === 0 && summary.excludedBooks.length === 0) {
    return null;
  }

  const readRatio =
    summary.totalMeasuredPages > 0
      ? Math.max(0, Math.min(1, summary.pagesRead / summary.totalMeasuredPages))
      : 0;
  const coveredRatio =
    summary.totalMeasuredPages > 0
      ? Math.max(
          0,
          Math.min(
            1,
            (summary.pagesRead + summary.inProgressRemainingPages) / summary.totalMeasuredPages,
          ),
        )
      : 0;
  const excludedCount = summary.excludedBooks.length;

  return (
    <section
      aria-label="Páginas lidas"
      className="soft-card rounded-[22px] p-5 sm:p-6"
    >
      <p className="text-[13px] font-semibold text-[var(--muted)]">Páginas lidas</p>
      <p className="font-display text-[40px] leading-none font-bold tracking-[-0.03em] text-[var(--ink)] tabular-nums mt-1">
        {formatNumber(summary.pagesRead)}
        <span className="text-[15px] font-semibold text-[var(--muted)] tracking-normal">
          {' '}
          de {formatNumber(summary.totalMeasuredPages)}
        </span>
      </p>

      <div
        aria-hidden="true"
        className="relative mt-4 h-2.5 rounded-full bg-[var(--soft)] overflow-hidden"
      >
        <div
          className="progress-transition absolute inset-0 h-full w-full origin-left bg-[var(--accent)]/40 transition-transform duration-300"
          style={{ transform: `scaleX(${coveredRatio})` }}
        />
        <div
          className="progress-transition absolute inset-0 h-full w-full origin-left bg-[var(--accent)] transition-transform duration-300"
          style={{ transform: `scaleX(${readRatio})` }}
        />
      </div>

      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted)] tabular-nums">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] shrink-0" />
          <span>Lidas: {formatNumber(summary.pagesRead)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]/40 shrink-0" />
          <span>Falta nas leituras em andamento: {formatNumber(summary.inProgressRemainingPages)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--soft)] border border-[var(--border)] shrink-0" />
          <span>Ainda não lidas: {formatNumber(summary.unreadPages)}</span>
        </span>
      </div>

      {excludedCount > 0 && (
        <div className="mt-3">
          <button
            type="button"
            aria-expanded={excludedOpen}
            onClick={() => setExcludedOpen((open) => !open)}
            className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 text-left text-[13px] text-[var(--muted)] hover:text-[var(--ink-2)] transition-colors cursor-pointer tabular-nums"
          >
            <Info aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>
              {formatNumber(excludedCount)}{' '}
              {excludedCount === 1 ? 'Livro ficou' : 'Livros ficaram'} de fora (sem nº de páginas)
            </span>
            <ChevronDown
              aria-hidden="true"
              className={[
                'w-3.5 h-3.5 transition-transform',
                excludedOpen ? 'rotate-180' : '',
              ].join(' ')}
            />
          </button>

          {excludedOpen && (
            <ul className="mt-1 md:mt-2 space-y-0 md:space-y-1 pl-5 list-disc text-[13px] text-[var(--muted)]">
              {summary.excludedBooks.map((book) => (
                <li key={book.id}>
                  <Link
                    to={`/livros/${book.id}`}
                    state={returnTo ? { returnTo } : undefined}
                    className="inline-flex items-center min-h-[44px] md:min-h-0 text-[var(--accent-dark)] hover:underline"
                  >
                    {book.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
