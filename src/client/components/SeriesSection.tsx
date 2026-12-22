import { ChevronRight, LibraryBig } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Book } from '@shared/books';
import {
  compareSeriesVolumes,
  isKnownVolumeInLibrary,
  type Series,
  type SeriesKnownVolume,
} from '@shared/series';
import { formatBookCount } from '../lib/shelf-ui';
import { BookCover } from './BookCover';

interface SeriesSectionProps {
  seriesList: Series[];
  booksBySeriesId: Map<string, Book[]>;
  knownVolumesBySeriesId: Map<string, SeriesKnownVolume[]>;
  loading: boolean;
}

export function SeriesSection({
  seriesList,
  booksBySeriesId,
  knownVolumesBySeriesId,
  loading,
}: SeriesSectionProps) {
  if (loading) {
    return (
      <div aria-busy="true" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="soft-card rounded-[20px] p-4 flex items-center gap-4 animate-pulse"
          >
            <div className="w-16 h-16 rounded-2xl bg-[var(--soft)] shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/3 rounded bg-[var(--soft)]" />
              <div className="h-3 w-1/2 rounded bg-[var(--soft)]/70" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (seriesList.length === 0) {
    return (
      <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
          <LibraryBig aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
        </div>
        <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
          Nenhuma Série registrada ainda
        </h2>
        <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[46ch]">
          Séries são criadas automaticamente ao vincular um Livro durante o cadastro ou na Ficha do
          Livro.
        </p>
      </section>
    );
  }

  return (
    <ul
      aria-label="Séries da Biblioteca"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
    >
      {seriesList.map((item) => {
        const seriesBooks = [...(booksBySeriesId.get(item.id) ?? [])].sort((a, b) =>
          compareSeriesVolumes(
            { volumeNumber: a.seriesVolume, title: a.title },
            { volumeNumber: b.seriesVolume, title: b.title },
          ),
        );
        const previewBooks = seriesBooks.slice(0, 3);
        const readCount = seriesBooks.filter((book) => book.readingStatus === 'lido').length;
        const missingCount = (knownVolumesBySeriesId.get(item.id) ?? []).filter(
          (vol) => !vol.dismissed && !isKnownVolumeInLibrary(vol, seriesBooks),
        ).length;

        const summaryParts = [formatBookCount(seriesBooks.length)];
        if (readCount > 0) {
          summaryParts.push(`${readCount} ${readCount === 1 ? 'lido' : 'lidos'}`);
        }
        if (missingCount > 0) {
          summaryParts.push(
            `${missingCount} ${missingCount === 1 ? 'faltante' : 'faltantes'}`,
          );
        }

        return (
          <li key={item.id}>
            <Link
              to={`/biblioteca/series/${item.id}`}
              className="group soft-card rounded-[20px] p-4 flex items-center gap-4 hover:border-[var(--accent)]/35 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              {previewBooks.length > 0 ? (
                <div className="flex items-center -space-x-3 shrink-0 pr-1">
                  {previewBooks.map((book) => (
                    <div
                      key={book.id}
                      className="w-10 shrink-0 rounded-[var(--radius-cover)] ring-2 ring-[var(--surface)]"
                    >
                      <BookCover
                        title={book.title}
                        authors={book.authors}
                        coverUrl={book.coverUrl}
                        coverSource={book.coverSource}
                        compact
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="w-12 h-14 rounded-xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center shrink-0">
                  <LibraryBig aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[15px] font-bold text-[var(--ink)] truncate group-hover:text-[var(--accent-dark)] transition-colors">
                  {item.name}
                </h2>
                <p className="text-[12px] text-[var(--muted)] mt-0.5 truncate tabular-nums">
                  {summaryParts.join(' · ')}
                </p>
              </div>

              <ChevronRight aria-hidden="true" className="w-4 h-4 text-[var(--muted)] group-hover:text-[var(--accent-dark)] shrink-0 transition-colors" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
