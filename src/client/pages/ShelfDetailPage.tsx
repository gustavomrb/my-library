import {
  ArrowLeft,
  BookMarked,
  FolderKanban,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Book } from '@shared/books';
import {
  resolveLibrarySort,
  resolveLibraryViewMode,
  sortLibraryBooks,
  type LibrarySortKey,
  type LibraryViewMode,
} from '@shared/library-query';
import type { BookShelf, Shelf } from '@shared/shelves';
import { BookCompactList } from '../components/BookCompactList';
import { BookGrid } from '../components/BookGrid';
import { LibraryViewControls } from '../components/LibraryViewControls';

const DeleteShelfModal = lazy(() =>
  import('../components/ShelfModals').then((m) => ({ default: m.DeleteShelfModal })),
);
const ManageShelfBooksModal = lazy(() =>
  import('../components/ShelfModals').then((m) => ({ default: m.ManageShelfBooksModal })),
);
const ShelfNameModal = lazy(() =>
  import('../components/ShelfModals').then((m) => ({ default: m.ShelfNameModal })),
);
import { type StatusBannerProps } from '../components/StatusBanner';
import { Toast } from '../components/Toast';
import { useSync } from '../context/SyncContext';
import { useMenuButton } from '../hooks/useMenuButton';
import { useReturnScrollRestoration } from '../hooks/useReturnScrollRestoration';
import { fetchBootstrap } from '../lib/books-api';
import { formatBookCount, matchesBookSearch } from '../lib/shelf-ui';
import { deleteShelf, setShelfBooks, updateShelf } from '../lib/shelves-api';

export function ShelfDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { snapshot } = useSync();
  const cachedShelf = id ? (snapshot?.shelves.find((item) => item.id === id) ?? null) : null;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const query = searchParams.get('q') ?? '';
  const sort = resolveLibrarySort(searchParams.get('ordem'));
  const viewMode = resolveLibraryViewMode(searchParams.get('modo'));

  const [shelf, setShelf] = useState<Shelf | null>(cachedShelf);
  const [books, setBooks] = useState<Book[]>(() => snapshot?.books ?? []);
  const [bookShelves, setBookShelves] = useState<BookShelf[]>(() => snapshot?.bookShelves ?? []);

  const [loading, setLoading] = useState(() => !cachedShelf);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(null);

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const menu = useMenuButton();
  const { returnTo: currentReturnTo, onBookOpen: handleBookOpen } =
    useReturnScrollRestoration(loading);

  function updateShelfParams(updates: {
    q?: string;
    ordem?: LibrarySortKey;
    modo?: LibraryViewMode;
  }) {
    const next = new URLSearchParams(window.location.search);
    if (updates.q !== undefined) {
      if (updates.q.length > 0) {
        next.set('q', updates.q);
      } else {
        next.delete('q');
      }
    }
    if (updates.ordem !== undefined) {
      if (updates.ordem !== 'recent_added') {
        next.set('ordem', updates.ordem);
      } else {
        next.delete('ordem');
      }
    }
    if (updates.modo !== undefined) {
      if (updates.modo !== 'grade') {
        next.set('modo', updates.modo);
      } else {
        next.delete('modo');
      }
    }
    setSearchParams(next, { replace: true });
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) {
        setNotFoundError('Prateleira não encontrada.');
        setLoading(false);
        return;
      }
      if (!cachedShelf) {
        setLoading(true);
      }
      setNotFoundError(null);
      const result = await fetchBootstrap();
      if (!active) return;
      if (!result.ok) {
        setNotFoundError(result.message);
        setLoading(false);
        return;
      }

      const foundShelf = result.data.shelves.find((item) => item.id === id) ?? null;
      if (!foundShelf) {
        setNotFoundError('Prateleira não encontrada.');
      } else {
        setShelf(foundShelf);
        setBooks(result.data.books);
        setBookShelves(result.data.bookShelves);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!snapshot || !id) return;
    const syncedShelf = snapshot.shelves.find((item) => item.id === id);
    if (!syncedShelf) return;
    setShelf(syncedShelf);
    setBooks(snapshot.books);
    setBookShelves(snapshot.bookShelves);
  }, [snapshot, id]);

  const shelfBookIds = useMemo(() => {
    if (!shelf) return [];
    return bookShelves
      .filter((link) => link.shelfId === shelf.id)
      .map((link) => link.bookId);
  }, [bookShelves, shelf]);

  const shelfBooks = useMemo(() => {
    const idSet = new Set(shelfBookIds);
    return books.filter((book) => idSet.has(book.id));
  }, [books, shelfBookIds]);

  const visibleBooks = useMemo(() => {
    const filtered = shelfBooks.filter((book) => matchesBookSearch(book, query));
    return sortLibraryBooks(filtered, sort);
  }, [shelfBooks, query, sort]);

  async function handleRename(nextName: string) {
    if (!shelf) return;
    setBusy(true);
    setRenameError(null);
    const result = await updateShelf(shelf.id, { name: nextName });
    setBusy(false);

    if (!result.ok) {
      setRenameError(result.message);
      return;
    }

    setShelf(result.data);
    setRenameOpen(false);
    setFeedback({
      tone: 'success',
      message: `Prateleira renomeada para "${result.data.name}".`,
    });
  }

  async function handleConfirmDelete() {
    if (!shelf) return;
    setBusy(true);
    const result = await deleteShelf(shelf.id);
    setBusy(false);

    if (!result.ok) {
      setDeleteOpen(false);
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    navigate('/biblioteca?secao=prateleiras', {
      replace: true,
      state: {
        statusMessage: `Prateleira "${shelf.name}" excluída. Seus Livros permanecem na Biblioteca.`,
      },
    });
  }

  async function handleSaveShelfBooks(nextBookIds: string[]) {
    if (!shelf) return;
    setBusy(true);
    setManageError(null);
    const result = await setShelfBooks(shelf.id, nextBookIds);
    setBusy(false);

    if (!result.ok) {
      setManageError(result.message);
      return;
    }

    setBookShelves((prev) => [
      ...prev.filter((link) => link.shelfId !== shelf.id),
      ...result.data.bookShelves,
    ]);
    setManageOpen(false);
    setFeedback({
      tone: 'success',
      message: `Prateleira atualizada (${formatBookCount(result.data.bookShelves.length)}).`,
    });
  }

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-5 animate-pulse">
        <div className="h-5 w-44 rounded bg-[var(--soft)]" />
        <div className="soft-card rounded-[22px] p-6 space-y-3">
          <div className="h-7 w-56 rounded bg-[var(--soft)]" />
          <div className="h-4 w-32 rounded bg-[var(--soft)]/70" />
        </div>
      </div>
    );
  }

  if (notFoundError || !shelf) {
    return (
      <div className="space-y-5 max-w-[680px]">
        <Link
          to="/biblioteca?secao=prateleiras"
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>Voltar para Prateleiras</span>
        </Link>

        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center space-y-3">
          <h1 className="font-display text-[19px] font-bold text-[var(--ink)]">
            Prateleira não encontrada
          </h1>
          <p className="text-[14px] text-[var(--muted)]">
            {notFoundError ?? 'Esta Prateleira pode ter sido excluída.'}
          </p>
          <Link
            to="/biblioteca?secao=prateleiras"
            className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px]"
          >
            Voltar para Prateleiras
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Barra superior com voltar + menu '...' */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/biblioteca?secao=prateleiras"
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>Voltar para Prateleiras</span>
        </Link>

        <div ref={menu.containerRef} className="relative">
          <button
            ref={menu.triggerRef}
            id="shelf-menu-button"
            type="button"
            aria-label="Mais opções"
            aria-haspopup="menu"
            aria-expanded={menu.open}
            aria-controls={menu.open ? 'shelf-menu' : undefined}
            onClick={menu.toggleMenu}
            onKeyDown={menu.handleTriggerKeyDown}
            className="w-11 h-11 md:w-9 md:h-9 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] grid place-items-center transition-colors cursor-pointer"
          >
            <MoreHorizontal aria-hidden="true" className="w-5 h-5" />
          </button>

          {menu.open && (
            <div
              ref={menu.menuRef}
              id="shelf-menu"
              role="menu"
              aria-label="Ações da Prateleira"
              tabIndex={-1}
              onKeyDown={menu.handleMenuKeyDown}
              className="absolute right-0 mt-2 w-56 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-[var(--shadow-popover)] p-1.5 z-40 space-y-0.5 focus:outline-none"
            >
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  menu.closeMenu();
                  setRenameError(null);
                  setRenameOpen(true);
                }}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors text-left cursor-pointer"
              >
                <Pencil aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>Renomear Prateleira</span>
              </button>

              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  menu.closeMenu();
                  setDeleteOpen(true);
                }}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--danger)] hover:bg-[var(--accent-tint)] transition-colors text-left cursor-pointer"
              >
                <Trash2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>Excluir Prateleira</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {feedback && (
        <Toast
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Cabeçalho da Prateleira */}
      <header className="soft-card rounded-[22px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] leading-[1.2] text-[var(--ink)] break-words">
            {shelf.name}
          </h1>
          <p className="text-[14px] text-[var(--muted)] mt-1 tabular-nums">
            {formatBookCount(shelfBooks.length)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setManageError(null);
            setManageOpen(true);
          }}
          className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] self-start sm:self-auto cursor-pointer shrink-0"
        >
          <FolderKanban aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
          <span>Gerenciar Livros</span>
        </button>
      </header>

      {/* Busca rápida + 5 ordenações + Grade/Lista dentro da Prateleira */}
      {shelfBooks.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={2}
            />
            <input
              type="search"
              aria-label="Buscar nesta Prateleira"
              value={query}
              onChange={(event) => updateShelfParams({ q: event.target.value })}
              placeholder="Buscar nesta Prateleira..."
              className="soft-input !pl-10 !pr-12 md:!pr-9 !py-0 h-11 md:h-9 text-[14px]"
            />
            {query.length > 0 && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => updateShelfParams({ q: '' })}
                className="w-11 h-11 md:w-7 md:h-7 rounded-full text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center absolute right-0 md:right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <LibraryViewControls
            sort={sort}
            onSortChange={(nextSort) => updateShelfParams({ ordem: nextSort })}
            viewMode={viewMode}
            onViewModeChange={(nextMode) => updateShelfParams({ modo: nextMode })}
          />
        </div>
      )}

      {/* Grade / Lista compacta de Livros ou estado vazio */}
      {shelfBooks.length === 0 ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <BookMarked aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
          </div>
          <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
            Nenhum Livro nesta Prateleira ainda
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
            Use &ldquo;Gerenciar Livros&rdquo; para selecionar vários Livros da sua Biblioteca de
            uma única vez.
          </p>
          <button
            type="button"
            onClick={() => {
              setManageError(null);
              setManageOpen(true);
            }}
            className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[14px] mt-5 cursor-pointer"
          >
            <FolderKanban aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
            <span>Gerenciar Livros</span>
          </button>
        </section>
      ) : visibleBooks.length === 0 ? (
        <section className="soft-card rounded-[22px] p-6 text-center space-y-2">
          <p className="text-[14px] text-[var(--muted)]">
            Nenhum Livro encontrado para &ldquo;{query.trim()}&rdquo; nesta Prateleira.
          </p>
          <button
            type="button"
            onClick={() => updateShelfParams({ q: '' })}
            className="inline-flex items-center justify-center min-h-[44px] md:min-h-0 px-3 py-2 md:p-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
          >
            Limpar busca
          </button>
        </section>
      ) : viewMode === 'lista' ? (
        <BookCompactList
          books={visibleBooks}
          ariaLabel="Livros da Prateleira"
          returnTo={currentReturnTo}
          onBookOpen={handleBookOpen}
        />
      ) : (
        <BookGrid
          books={visibleBooks}
          ariaLabel="Livros da Prateleira"
          returnTo={currentReturnTo}
          onBookOpen={handleBookOpen}
        />
      )}

      <Suspense fallback={null}>
        {renameOpen && (
          <ShelfNameModal
            mode="rename"
            initialName={shelf.name}
            busy={busy}
            errorMessage={renameError}
            onClose={() => setRenameOpen(false)}
            onSubmit={handleRename}
          />
        )}

        {deleteOpen && (
          <DeleteShelfModal
            shelfName={shelf.name}
            bookCount={shelfBooks.length}
            busy={busy}
            onCancel={() => setDeleteOpen(false)}
            onConfirm={handleConfirmDelete}
          />
        )}

        {manageOpen && (
          <ManageShelfBooksModal
            shelfName={shelf.name}
            books={books}
            initialBookIds={shelfBookIds}
            busy={busy}
            errorMessage={manageError}
            onClose={() => setManageOpen(false)}
            onSave={handleSaveShelfBooks}
          />
        )}
      </Suspense>
    </div>
  );
}
