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
  const [detailsOpen, setDetailsOpen] = useState(false);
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
      className="soft-card rounded-[18px] px-4 py-2.5 sm:px-5 sm:py-3"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="text-[12px] font-semibold text-[var(--muted)] whitespace-nowrap">
            Páginas lidas
          </span>
          <span className="font-display text-[15px] sm:text-[19px] leading-tight font-bold tracking-[-0.02em] text-[var(--ink)] tabular-nums whitespace-nowrap">
            {formatNumber(summary.pagesRead)}
            <span className="text-[13px] font-semibold text-[var(--muted)] tracking-normal">
              {' '}
              de {formatNumber(summary.totalMeasuredPages)}
            </span>
          </span>
        </div>

        <div
          aria-hidden="true"
          className="relative h-2 flex-1 min-w-[90px] max-w-[260px] rounded-full bg-[var(--soft)] overflow-hidden"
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

        <button
          type="button"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((open) => !open)}
          className="ml-auto inline-flex items-center gap-1 min-h-[44px] md:min-h-[32px] px-2 -mr-2 rounded-lg text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--bg)] transition-colors cursor-pointer shrink-0"
        >
          <span>{detailsOpen ? 'Ocultar' : 'Detalhes'}</span>
          <ChevronDown
            aria-hidden="true"
            className={['w-3.5 h-3.5 transition-transform', detailsOpen ? 'rotate-180' : ''].join(
              ' ',
            )}
          />
        </button>
      </div>

      {detailsOpen && (
        <div className="mt-2.5 pt-2.5 border-t border-[var(--border)] space-y-2.5">
          <p className="text-[12px] text-[var(--muted)] leading-relaxed">
            Soma apenas Livros com número de páginas informado fora da Lista de desejos. Ao
            iniciar uma releitura (Lido → Lendo), o total acompanha o progresso atual.
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted)] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] shrink-0" />
              <span>Lidas: {formatNumber(summary.pagesRead)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]/40 shrink-0"
              />
              <span>
                Falta nas leituras em andamento: {formatNumber(summary.inProgressRemainingPages)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-[var(--soft)] border border-[var(--border)] shrink-0"
              />
              <span>Ainda não lidas: {formatNumber(summary.unreadPages)}</span>
            </span>
          </div>

          {excludedCount > 0 && (
            <div>
              <button
                type="button"
                aria-expanded={excludedOpen}
                onClick={() => setExcludedOpen((open) => !open)}
                className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 text-left text-[13px] text-[var(--muted)] hover:text-[var(--ink-2)] transition-colors cursor-pointer tabular-nums"
              >
                <Info aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {formatNumber(excludedCount)}{' '}
                  {excludedCount === 1 ? 'Livro ficou' : 'Livros ficaram'} de fora (sem nº de
                  páginas)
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
        </div>
      )}
    </section>
  );
}
