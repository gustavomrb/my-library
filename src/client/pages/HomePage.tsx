import {
  BookCheck,
  Bookmark,
  FolderOpen,
  Plus,
  Settings,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getLocalTodayIsoDate, type Book } from '@shared/books';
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
import { NoteFormModal, type NoteFormPayload } from '../components/NoteModals';
import { ClosureModal, ProgressModal } from '../components/ReadingTransitionModals';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { useAuth } from '../context/AuthContext';
import { fetchBootstrap, updateBook } from '../lib/books-api';
import { createBookNote } from '../lib/notes-api';

type ActiveHomeModal =
  | { kind: 'progress'; bookId: string }
  | { kind: 'closure'; bookId: string }
  | { kind: 'note'; bookId: string }
  | null;

export function HomePage() {
  const { user } = useAuth();
  const displayName = user?.name || 'Leitora';

  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusBannerProps | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeModal, setActiveModal] = useState<ActiveHomeModal>(null);
  const [busyBookId, setBusyBookId] = useState<string | null>(null);
  const [noteModalError, setNoteModalError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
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

  const viewState = useMemo(() => getHomeViewState(books), [books]);
  const readingBooks = useMemo(() => getReadingBooks(books), [books]);
  const recentBooks = useMemo(() => getRecentBooks(books, 10), [books]);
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

  async function handleSaveProgress(
    book: Book,
    patch: { currentPage?: number; progressPercent?: number },
  ) {
    setBusyBookId(book.id);
    setStatus(null);
    const result = await updateBook(book.id, patch);
    setBusyBookId(null);

    if (!result.ok) {
      setStatus({ tone: 'error', message: result.message });
      return;
    }

    replaceBook(result.data);
    setActiveModal(null);
    setStatus({
      tone: 'success',
      message: `Progresso de leitura atualizado para ${result.data.progressPercent}%.`,
    });
  }

  async function handleMarkAsRead(book: Book) {
    setBusyBookId(book.id);
    setStatus(null);
    const result = await updateBook(book.id, {
      readingStatus: 'lido',
      progressPercent: 100,
      ...(book.totalPages !== null && book.totalPages > 0
        ? { currentPage: book.totalPages }
        : {}),
      ...(book.finishedAt === null ? { finishedAt: getLocalTodayIsoDate() } : {}),
    });
    setBusyBookId(null);

    if (!result.ok) {
      setStatus({ tone: 'error', message: result.message });
      return;
    }

    replaceBook(result.data);
    setActiveModal({ kind: 'closure', bookId: result.data.id });
    setStatus({
      tone: 'success',
      message: `“${result.data.title}” marcado como Lido.`,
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
    setBusyBookId(book.id);
    setStatus(null);
    const result = await updateBook(book.id, patch);
    setBusyBookId(null);

    if (!result.ok) {
      setStatus({ tone: 'error', message: result.message });
      return;
    }

    replaceBook(result.data);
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
          <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] leading-tight text-[var(--ink)]">
            Olá, {displayName}
          </h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-1">{headerSubtitle}</p>
        </div>

        <Link
          to="/configuracoes"
          aria-label="Configurações"
          className="md:hidden w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] grid place-items-center shrink-0 hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <Settings className="w-[18px] h-[18px]" strokeWidth={2} />
        </Link>
      </header>

      {status && <StatusBanner tone={status.tone} message={status.message} />}

      {loadError ? (
        <section className="soft-card rounded-[22px] p-6 space-y-3">
          <StatusBanner tone="error" message={loadError} />
          <button
            type="button"
            onClick={() => void loadData()}
            className="soft-btn-primary px-4 py-2 text-[13.5px] cursor-pointer"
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
            <h2 className="font-display text-[19px] sm:text-[21px] font-bold tracking-[-0.02em] text-[var(--ink)]">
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
              className="soft-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[14px]"
            >
              <Plus className="w-4 h-4" strokeWidth={2.4} />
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
            <Link
              to="/biblioteca?secao=acervo"
              className="soft-card rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-2 hover:bg-[var(--soft)]/45 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-xl bg-[var(--acervo-bg)] text-[var(--acervo-fg)] grid place-items-center shrink-0">
                  <BookCheck className="w-4 h-4" strokeWidth={2.1} />
                </span>
                <span className="font-display text-[20px] sm:text-[22px] font-bold text-[var(--ink)] tabular-nums">
                  {shortcutCounts.acervoCount}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block font-display text-[13.5px] sm:text-[14.5px] font-bold text-[var(--ink)] truncate">
                  Acervo
                </span>
                <span className="hidden sm:block text-[12px] text-[var(--muted)] truncate">
                  Livros que você possui
                </span>
              </div>
            </Link>

            <Link
              to="/biblioteca?secao=lista_de_desejos"
              className="soft-card rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-2 hover:bg-[var(--soft)]/45 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-xl bg-[var(--desejos-bg)] text-[var(--desejos-fg)] grid place-items-center shrink-0">
                  <Bookmark className="w-4 h-4" strokeWidth={2.1} />
                </span>
                <span className="font-display text-[20px] sm:text-[22px] font-bold text-[var(--ink)] tabular-nums">
                  {shortcutCounts.wishlistCount}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block font-display text-[13.5px] sm:text-[14.5px] font-bold text-[var(--ink)] truncate">
                  Lista de desejos
                </span>
                <span className="hidden sm:block text-[12px] text-[var(--muted)] truncate">
                  Para adquirir depois
                </span>
              </div>
            </Link>

            <Link
              to="/biblioteca?secao=prateleiras"
              className="soft-card rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-2 hover:bg-[var(--soft)]/45 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-xl bg-[var(--soft)] text-[var(--accent-dark)] grid place-items-center shrink-0">
                  <FolderOpen className="w-4 h-4" strokeWidth={2.1} />
                </span>
                <span className="font-display text-[20px] sm:text-[22px] font-bold text-[var(--ink)] tabular-nums">
                  {shortcutCounts.shelvesCount}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block font-display text-[13.5px] sm:text-[14.5px] font-bold text-[var(--ink)] truncate">
                  Prateleiras
                </span>
                <span className="hidden sm:block text-[12px] text-[var(--muted)] truncate">
                  Agrupamentos livres
                </span>
              </div>
            </Link>
          </section>

          <section aria-labelledby="recent-books-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="recent-books-heading"
                className="font-display text-[18px] font-bold tracking-[-0.02em] text-[var(--ink)]"
              >
                Adicionados recentemente
              </h2>
              <Link
                to="/biblioteca"
                className="text-[13px] font-semibold text-[var(--accent-dark)] hover:underline"
              >
                Abrir Biblioteca
              </Link>
            </div>

            <ul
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
                    <div className="transition-transform duration-150 group-hover:-translate-y-0.5">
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
                      <p className="text-[11.5px] text-[var(--muted)] truncate mt-0.5">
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
    </div>
  );
}
