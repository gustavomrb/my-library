import {
  BookMarked,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  PenLine,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Book } from '@shared/books';
import { BookCover } from './BookCover';
import { ProgressRing } from './ProgressRing';

interface HomeReadingCarouselProps {
  readingBooks: Book[];
  noteCountsByBookId: Map<string, number>;
  busyBookId: string | null;
  onOpenProgress: (book: Book) => void;
  onOpenNote: (book: Book) => void;
  onMarkAsRead: (book: Book) => void;
}

function formatNotesCount(count: number): string {
  if (count === 0) return 'Sem Anotações ainda';
  if (count === 1) return '1 Anotação';
  return `${count} Anotações`;
}

function formatProgressMeta(book: Book): string {
  if (book.totalPages !== null && book.totalPages > 0) {
    const page = book.currentPage ?? Math.round((book.progressPercent / 100) * book.totalPages);
    return `Página ${page} de ${book.totalPages}`;
  }
  return `${book.progressPercent}% concluído`;
}

export function HomeReadingCarousel({
  readingBooks,
  noteCountsByBookId,
  busyBookId,
  onOpenProgress,
  onOpenNote,
  onMarkAsRead,
}: HomeReadingCarouselProps) {
  if (readingBooks.length === 0) {
    return (
      <section
        aria-labelledby="between-reads-heading"
        className="soft-card rounded-[22px] p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2
            id="between-reads-heading"
            className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
          >
            Qual será o próximo Livro?
          </h2>
          <p className="text-[14px] text-[var(--muted)] max-w-[54ch] leading-relaxed">
            Você não tem nenhum Livro em Lendo agora. Escolha uma leitura não iniciada no seu
            Acervo, explore sua Lista de desejos ou confira novas Recomendações.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/biblioteca?secao=acervo&estado=nao_iniciado"
            className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px]"
          >
            <BookMarked aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
            <span>Não iniciados no Acervo</span>
          </Link>

          <Link
            to="/biblioteca?secao=lista_de_desejos"
            className="inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors"
          >
            <Bookmark aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
            <span>Lista de desejos</span>
          </Link>

          <Link
            to="/recomendacoes"
            className="inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors"
          >
            <Compass aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
            <span>Recomendações</span>
          </Link>
        </div>
      </section>
    );
  }

  const isSingle = readingBooks.length === 1;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || isSingle) return;
    function updateArrows() {
      const node = scrollRef.current;
      if (!node) return;
      setCanScrollLeft(node.scrollLeft > 4);
      setCanScrollRight(node.scrollLeft + node.clientWidth < node.scrollWidth - 4);
    }
    updateArrows();
    el.addEventListener('scroll', updateArrows, { passive: true });
    window.addEventListener('resize', updateArrows);
    return () => {
      el.removeEventListener('scroll', updateArrows);
      window.removeEventListener('resize', updateArrows);
    };
  }, [isSingle, readingBooks.length]);

  function scrollByCard(direction: -1 | 1) {
    scrollRef.current?.scrollBy({ left: direction * 360, behavior: 'smooth' });
  }

  return (
    <section aria-labelledby="reading-now-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="reading-now-heading"
          className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
        >
          Lendo agora
        </h2>
        <div className="flex items-center gap-2 shrink-0">
          {!isSingle && (canScrollLeft || canScrollRight) && (
            <div className="hidden md:flex items-center gap-1">
              <button
                type="button"
                aria-label="Rolar leituras para a esquerda"
                disabled={!canScrollLeft}
                onClick={() => scrollByCard(-1)}
                className="w-8 h-8 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-2)] hover:bg-[var(--soft)] disabled:opacity-40 disabled:cursor-not-allowed grid place-items-center transition-colors cursor-pointer"
              >
                <ChevronLeft aria-hidden="true" className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Rolar leituras para a direita"
                disabled={!canScrollRight}
                onClick={() => scrollByCard(1)}
                className="w-8 h-8 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-2)] hover:bg-[var(--soft)] disabled:opacity-40 disabled:cursor-not-allowed grid place-items-center transition-colors cursor-pointer"
              >
                <ChevronRight aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>
          )}
          <Link
            to="/biblioteca?estado=lendo"
            className="inline-flex items-center min-h-[44px] md:min-h-0 px-1 md:px-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline shrink-0"
          >
            Ver todos
          </Link>
        </div>
      </div>

      <div
        ref={scrollRef}
        role="list"
        aria-label="Livros em Lendo"
        className={
          isSingle
            ? 'grid grid-cols-1 max-w-[580px]'
            : 'flex gap-3.5 overflow-x-auto pb-1.5 -mx-1 px-1 snap-x snap-mandatory'
        }
      >
        {readingBooks.map((book, index) => {
          const noteCount = noteCountsByBookId.get(book.id) ?? 0;
          const isBusy = busyBookId === book.id;

          return (
            <article
              key={book.id}
              role="listitem"
              aria-label={`Lendo: ${book.title}`}
              className={[
                'soft-card rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-4',
                isSingle
                  ? 'w-full'
                  : 'snap-start shrink-0 w-[308px] sm:w-[348px] lg:w-[368px]',
              ].join(' ')}
            >
              <Link
                to={`/livros/${book.id}`}
                state={{ returnTo: '/' }}
                className="group flex items-start gap-3.5 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-xl"
              >
                <div className="w-[74px] sm:w-[82px] shrink-0">
                  <BookCover
                    title={book.title}
                    authors={book.authors}
                    coverUrl={book.coverUrl}
                    coverSource={book.coverSource}
                    priority={index === 0}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="min-w-0">
                    <h3 className="font-display text-[15px] font-bold leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--accent-dark)] transition-colors">
                      {book.title}
                    </h3>
                    <p className="text-[12px] text-[var(--muted)] truncate mt-0.5">
                      {book.authors.join(', ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <ProgressRing percent={book.progressPercent} size={50} strokeWidth={4.2} />
                    <div className="min-w-0 text-[12px] leading-snug">
                      <p className="font-semibold text-[var(--ink)] truncate tabular-nums">
                        {formatProgressMeta(book)}
                      </p>
                      <p className="text-[var(--muted)] mt-0.5 tabular-nums">
                        {formatNotesCount(noteCount)}
                      </p>
                    </div>
                  </div>
                </div>
              </Link>

              <div className="space-y-2">
                {book.progressPercent === 100 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onMarkAsRead(book)}
                    className="soft-btn-primary w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 text-[13px] cursor-pointer"
                  >
                    <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                    <span>Marcar como Lido</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onOpenProgress(book)}
                    className="inline-flex items-center justify-center min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    Atualizar progresso
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onOpenNote(book)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <PenLine aria-hidden="true" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                    <span>Anotar</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
