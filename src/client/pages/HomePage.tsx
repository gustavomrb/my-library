import {
  BookCheck,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Plus,
  Settings,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getLocalTodayIsoDate, type Book, type UpdateBookInput } from '@shared/books';
import {
  countNotesByBookId,
  getHomeShortcutCounts,
  getHomeViewState,
  getReadingBooks,
  getRecentBooks,
} from '@shared/home';
import type { Note } from '@shared/notes';
import type { Shelf } from '@shared/shelves';
import { BookCover } from '../components/BookCover';
import { HomeInlineSearch } from '../components/HomeInlineSearch';
import { HomeReadingCarousel } from '../components/HomeReadingCarousel';
import type { NoteFormPayload } from '../components/NoteModals';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { Toast } from '../components/Toast';

const NoteFormModal = lazy(() =>
  import('../components/NoteModals').then((m) => ({ default: m.NoteFormModal })),
);
const ClosureModal = lazy(() =>
  import('../components/ReadingTransitionModals').then((m) => ({ default: m.ClosureModal })),
);
const ProgressModal = lazy(() =>
  import('../components/ReadingTransitionModals').then((m) => ({ default: m.ProgressModal })),
);
import { useAuth } from '../context/AuthContext';
import { useSync } from '../context/SyncContext';
import { fetchBootstrap, updateBook } from '../lib/books-api';
import { createBookNote } from '../lib/notes-api';

type ActiveHomeModal =
  | { kind: 'progress'; bookId: string }
  | { kind: 'closure'; bookId: string }
  | { kind: 'note'; bookId: string }
  | null;

export function HomePage() {
  const { user } = useAuth();
  const { snapshot } = useSync();
  const displayName = user?.name || 'Leitora';

  const [books, setBooks] = useState<Book[]>(() => snapshot?.books ?? []);
  const [notes, setNotes] = useState<Note[]>(() => snapshot?.notes ?? []);
  const [shelves, setShelves] = useState<Shelf[]>(() => snapshot?.shelves ?? []);
  const [loading, setLoading] = useState(() => !snapshot);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusBannerProps | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeModal, setActiveModal] = useState<ActiveHomeModal>(null);
  const [busyBookId, setBusyBookId] = useState<string | null>(null);
  const [noteModalError, setNoteModalError] = useState<string | null>(null);
  const recentScrollRef = useRef<HTMLUListElement>(null);
  const [recentCanScrollLeft, setRecentCanScrollLeft] = useState(false);
  const [recentCanScrollRight, setRecentCanScrollRight] = useState(false);

  const loadData = useCallback(async () => {
    if (!snapshot) {
      setLoading(true);
    }
    setLoadError(null);
    const result = await fetchBootstrap();
    if (!result.ok) {
      setLoadError(result.message);
      setLoading(false);
      return;
    }
    setBooks(result.data.books);
    setNotes(result.data.notes);
    setShelves(result.data.shelves);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!snapshot) return;
    setBooks(snapshot.books);
    setNotes(snapshot.notes);
    setShelves(snapshot.shelves);
  }, [snapshot]);

  const viewState = useMemo(() => getHomeViewState(books), [books]);
  const readingBooks = useMemo(() => getReadingBooks(books), [books]);
  const recentBooks = useMemo(() => getRecentBooks(books, 10), [books]);

  useEffect(() => {
    const el = recentScrollRef.current;
    if (!el) return;
    function updateArrows() {
      const node = recentScrollRef.current;
      if (!node) return;
      setRecentCanScrollLeft(node.scrollLeft > 4);
      setRecentCanScrollRight(node.scrollLeft + node.clientWidth < node.scrollWidth - 4);
    }
    updateArrows();
    el.addEventListener('scroll', updateArrows, { passive: true });
    window.addEventListener('resize', updateArrows);
    return () => {
      el.removeEventListener('scroll', updateArrows);
      window.removeEventListener('resize', updateArrows);
    };
  }, [recentBooks.length, loading]);
  const noteCountsByBookId = useMemo(() => countNotesByBookId(notes), [notes]);
  const shortcutCounts = useMemo(
    () => getHomeShortcutCounts(books, shelves),
    [books, shelves],
  );

  const modalBook = useMemo(() => {
    if (!activeModal) return null;
    return books.find((item) => item.id === activeModal.bookId) ?? null;
  }, [activeModal, books]);

  function replaceBook(updated: Book) {
    setBooks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }

  async function patchBook(bookId: string, patch: UpdateBookInput): Promise<Book | null> {
    setBusyBookId(bookId);
    setStatus(null);
    const result = await updateBook(bookId, patch);
    setBusyBookId(null);

    if (!result.ok) {
      setStatus({ tone: 'error', message: result.message });
      return null;
    }

    replaceBook(result.data);
    return result.data;
  }

  async function handleSaveProgress(
    book: Book,
    patch: { currentPage?: number; progressPercent?: number },
  ) {
    const updated = await patchBook(book.id, patch);
    if (!updated) return;

    setActiveModal(null);
    setStatus({
      tone: 'success',
      message: `Progresso de leitura atualizado para ${updated.progressPercent}%.`,
    });
  }

  async function handleMarkAsRead(book: Book) {
    const updated = await patchBook(book.id, {
      readingStatus: 'lido',
      progressPercent: 100,
      ...(book.totalPages !== null && book.totalPages > 0
        ? { currentPage: book.totalPages }
        : {}),
      ...(book.finishedAt === null ? { finishedAt: getLocalTodayIsoDate() } : {}),
    });
    if (!updated) return;

    setActiveModal({ kind: 'closure', bookId: updated.id });
    setStatus({
      tone: 'success',
      message: `“${updated.title}” marcado como Lido.`,
    });
  }

  async function handleSaveClosure(
    book: Book,
    patch: {
      ratingHalfStars: number | null;
      isFavorite: boolean;
      impressionText: string | null;
      finishedAt: string | null;
    },
  ) {
    const updated = await patchBook(book.id, patch);
    if (!updated) return;

    setActiveModal(null);
    setStatus({ tone: 'success', message: 'Fechamento da leitura salvo.' });
  }

  async function handleCreateNote(book: Book, payload: NoteFormPayload) {
    setBusyBookId(book.id);
    setNoteModalError(null);
    setStatus(null);
    const result = await createBookNote(book.id, payload);
    setBusyBookId(null);

    if (!result.ok) {
      setNoteModalError(result.message);
      return;
    }

    setNotes((prev) => [result.data, ...prev]);
    setActiveModal(null);
    setStatus({
      tone: 'success',
      message: `Anotação salva em “${book.title}”.`,
    });
  }

  const headerSubtitle = loading
    ? 'Seu espaço pessoal de leitura e descoberta.'
    : viewState === 'first_use'
      ? 'Seu espaço pessoal de leitura e descoberta.'
      : viewState === 'reading'
        ? `Você está lendo ${readingBooks.length} ${readingBooks.length === 1 ? 'Livro' : 'Livros'} agora.`
        : 'Entre leituras.';

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] leading-tight text-[var(--ink)]">
            Olá, {displayName}
          </h1>
          <p className="text-[14px] text-[var(--muted)] mt-1">{headerSubtitle}</p>
        </div>

        <Link
          to="/configuracoes"
          aria-label="Configurações"
          className="md:hidden w-11 h-11 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] grid place-items-center shrink-0 hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <Settings aria-hidden="true" className="w-[18px] h-[18px]" strokeWidth={2} />
        </Link>
      </header>

      {status && (
        <Toast
          tone={status.tone}
          message={status.message}
          onDismiss={() => setStatus(null)}
        />
      )}

      {loadError ? (
        <section className="soft-card rounded-[22px] p-6 space-y-3">
          <StatusBanner tone="error" message={loadError} />
          <button
            type="button"
            onClick={() => void loadData()}
            className="soft-btn-primary inline-flex items-center justify-center min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] cursor-pointer"
          >
            Tentar novamente
          </button>
        </section>
      ) : loading ? (
        <div aria-busy="true" className="space-y-4">
          <div className="h-12 rounded-2xl bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
          <div className="h-44 rounded-[22px] bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
          <div className="grid grid-cols-3 gap-3">
            <div className="h-20 rounded-[18px] bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
            <div className="h-20 rounded-[18px] bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
            <div className="h-20 rounded-[18px] bg-[var(--surface)] border border-[var(--border)] animate-pulse" />
          </div>
        </div>
      ) : viewState === 'first_use' ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-7 space-y-5">
          <div className="space-y-1.5">
            <h2 className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]">
              Comece sua Biblioteca
            </h2>
            <p className="text-[14px] text-[var(--muted)] max-w-[52ch] leading-relaxed">
              Registre seu primeiro Livro para acompanhar o Progresso de leitura, guardar Anotações
              e consultar seu Acervo ou Lista de desejos em segundos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/adicionar"
              className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[14px]"
            >
              <Plus aria-hidden="true" className="w-4 h-4" strokeWidth={2.4} />
              <span>Adicionar primeiro Livro</span>
            </Link>
          </div>
        </section>
      ) : (
        <>
          <HomeInlineSearch
            books={books}
            query={searchQuery}
            onQueryChange={setSearchQuery}
          />

          <HomeReadingCarousel
            readingBooks={readingBooks}
            noteCountsByBookId={noteCountsByBookId}
            busyBookId={busyBookId}
            onOpenProgress={(book) => setActiveModal({ kind: 'progress', bookId: book.id })}
            onOpenNote={(book) => {
              setNoteModalError(null);
              setActiveModal({ kind: 'note', bookId: book.id });
            }}
            onMarkAsRead={(book) => void handleMarkAsRead(book)}
          />

          <section aria-label="Atalhos da Biblioteca" className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
            {(
              [
                {
                  to: '/biblioteca?secao=acervo',
                  icon: BookCheck,
                  iconStyle: 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)]',
                  count: shortcutCounts.acervoCount,
                  label: 'Acervo',
                  subtitle: 'Livros que você possui',
                },
                {
                  to: '/biblioteca?secao=lista_de_desejos',
                  icon: Bookmark,
                  iconStyle: 'bg-[var(--desejos-bg)] text-[var(--desejos-fg)]',
                  count: shortcutCounts.desejosCount,
                  label: 'Lista de desejos',
                  subtitle: 'Para adquirir depois',
                },
                {
                  to: '/biblioteca?secao=prateleiras',
                  icon: FolderOpen,
                  iconStyle: 'bg-[var(--soft)] text-[var(--accent-dark)]',
                  count: shortcutCounts.shelvesCount,
                  label: 'Prateleiras',
                  subtitle: 'Agrupamentos livres',
                },
              ] as const
            ).map(({ to, icon: Icon, iconStyle, count, label, subtitle }) => (
              <Link
                key={to}
                to={to}
                className="soft-card rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-2 hover:bg-[var(--soft)]/45 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`w-8 h-8 rounded-xl ${iconStyle} grid place-items-center shrink-0`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={2.1} />
                  </span>
                  <span className="font-display text-[19px] font-bold text-[var(--ink)] tabular-nums">
                    {count}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="block font-display text-[13px] sm:text-[15px] font-bold leading-tight text-[var(--ink)] line-clamp-2 sm:truncate">
                    {label}
                  </span>
                  <span className="hidden sm:block text-[12px] text-[var(--muted)] truncate">
                    {subtitle}
                  </span>
                </div>
              </Link>
            ))}
          </section>

          <section aria-labelledby="recent-books-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="recent-books-heading"
                className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
              >
                Adicionados recentemente
              </h2>
              <div className="flex items-center gap-2 shrink-0">
                {(recentCanScrollLeft || recentCanScrollRight) && (
                  <div className="hidden md:flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Rolar livros recentes para a esquerda"
                      disabled={!recentCanScrollLeft}
                      onClick={() =>
                        recentScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' })
                      }
                      className="w-8 h-8 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-2)] hover:bg-[var(--soft)] disabled:opacity-40 disabled:cursor-not-allowed grid place-items-center transition-colors cursor-pointer"
                    >
                      <ChevronLeft aria-hidden="true" className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Rolar livros recentes para a direita"
                      disabled={!recentCanScrollRight}
                      onClick={() =>
                        recentScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' })
                      }
                      className="w-8 h-8 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-2)] hover:bg-[var(--soft)] disabled:opacity-40 disabled:cursor-not-allowed grid place-items-center transition-colors cursor-pointer"
                    >
                      <ChevronRight aria-hidden="true" className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <Link
                  to="/biblioteca"
                  className="inline-flex items-center min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline"
                >
                  Abrir Biblioteca
                </Link>
              </div>
            </div>

            <ul
              ref={recentScrollRef}
              aria-label="Livros adicionados recentemente"
              className="flex gap-3 sm:gap-3.5 overflow-x-auto pb-2 -mx-1 px-1 snap-x snap-mandatory"
            >
              {recentBooks.map((book) => (
                <li
                  key={book.id}
                  className="snap-start shrink-0 w-[112px] sm:w-[132px]"
                >
                  <Link
                    to={`/livros/${book.id}`}
                    state={{ returnTo: '/' }}
                    className="group block space-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-2xl"
                  >
                    <div className="book-cover-lift">
                      <BookCover
                        title={book.title}
                        authors={book.authors}
                        coverUrl={book.coverUrl}
                        coverSource={book.coverSource}
                      />
                    </div>
                    <div className="min-w-0 px-0.5">
                      <h3 className="font-display text-[13px] font-bold leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--accent-dark)] transition-colors">
                        {book.title}
                      </h3>
                      <p className="text-[12px] text-[var(--muted)] truncate mt-0.5">
                        {book.authors.join(', ')}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <Suspense fallback={null}>
        {activeModal?.kind === 'progress' && modalBook && (
          <ProgressModal
            book={modalBook}
            busy={busyBookId === modalBook.id}
            onClose={() => setActiveModal(null)}
            onSaveProgress={(patch) => handleSaveProgress(modalBook, patch)}
            onMarkAsRead={() => handleMarkAsRead(modalBook)}
          />
        )}

        {activeModal?.kind === 'closure' && modalBook && (
          <ClosureModal
            book={modalBook}
            busy={busyBookId === modalBook.id}
            onSkip={() => setActiveModal(null)}
            onSave={(patch) => handleSaveClosure(modalBook, patch)}
          />
        )}

        {activeModal?.kind === 'note' && modalBook && (
          <NoteFormModal
            mode="create"
            book={modalBook}
            busy={busyBookId === modalBook.id}
            errorMessage={noteModalError}
            onClose={() => {
              setNoteModalError(null);
              setActiveModal(null);
            }}
            onSubmit={(payload) => handleCreateNote(modalBook, payload)}
          />
        )}
      </Suspense>
    </div>
  );
}
