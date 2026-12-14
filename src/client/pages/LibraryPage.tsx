import { BookMarked, FolderPlus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { Book } from '@shared/books';
import type { BookShelf, Shelf } from '@shared/shelves';
import { BookGrid } from '../components/BookGrid';
import { ShelfNameModal } from '../components/ShelfModals';
import { ShelvesSection } from '../components/ShelvesSection';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { fetchBootstrap } from '../lib/books-api';
import { insertShelfSorted } from '../lib/shelf-ui';
import { createShelf } from '../lib/shelves-api';

type LibrarySection = 'todos' | 'acervo' | 'lista_de_desejos' | 'prateleiras' | 'series';

interface SectionConfig {
  key: LibrarySection;
  label: string;
  filter?: (book: Book) => boolean;
  emptyTitle: string;
  emptyDescription: string;
  addBookLink?: string;
}

const SECTION_LIST: SectionConfig[] = [
  {
    key: 'todos',
    label: 'Todos',
    filter: () => true,
    emptyTitle: 'Sua Biblioteca ainda está vazia',
    emptyDescription:
      'Quando você adicionar seus Livros, eles aparecerão aqui organizados por Situação de posse e Estado de leitura.',
    addBookLink: '/adicionar?posse=no_acervo',
  },
  {
    key: 'acervo',
    label: 'Acervo',
    filter: (book) => book.ownershipStatus === 'no_acervo',
    emptyTitle: 'Nenhum Livro no Acervo ainda',
    emptyDescription: 'Adicione os Livros que você já possui para consultá-los aqui.',
    addBookLink: '/adicionar?posse=no_acervo',
  },
  {
    key: 'lista_de_desejos',
    label: 'Lista de desejos',
    filter: (book) => book.ownershipStatus === 'lista_de_desejos',
    emptyTitle: 'Sua Lista de desejos está vazia',
    emptyDescription:
      'Salve Livros que deseja adquirir ou ler no futuro na sua Lista de desejos.',
    addBookLink: '/adicionar?posse=lista_de_desejos',
  },
  {
    key: 'prateleiras',
    label: 'Prateleiras',
    emptyTitle: 'Nenhuma Prateleira criada ainda',
    emptyDescription:
      'Crie suas próprias Prateleiras livres para organizar seus Livros do jeito que fizer sentido para você.',
  },
  {
    key: 'series',
    label: 'Séries',
    emptyTitle: 'Séries em breve',
    emptyDescription:
      'O acompanhamento de Séries e volumes conhecidos será habilitado nas próximas entregas.',
  },
];

const SECTION_BY_KEY = Object.fromEntries(
  SECTION_LIST.map((item) => [item.key, item]),
) as Record<LibrarySection, SectionConfig>;

function resolveInitialSection(param: string | null): LibrarySection {
  if (param && param in SECTION_BY_KEY) {
    return param as LibrarySection;
  }
  return 'todos';
}

interface LibraryLocationState {
  statusMessage?: string;
}

export function LibraryPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const locationState = location.state as LibraryLocationState | null;

  const [section, setSection] = useState<LibrarySection>(() =>
    resolveInitialSection(searchParams.get('secao')),
  );
  const [books, setBooks] = useState<Book[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [bookShelves, setBookShelves] = useState<BookShelf[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(
    locationState?.statusMessage
      ? { tone: 'success', message: locationState.statusMessage }
      : null,
  );

  const [createShelfOpen, setCreateShelfOpen] = useState(false);
  const [creatingShelf, setCreatingShelf] = useState(false);
  const [createShelfError, setCreateShelfError] = useState<string | null>(null);

  useEffect(() => {
    setSection(resolveInitialSection(searchParams.get('secao')));
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const result = await fetchBootstrap();
      if (!active) return;
      if (result.ok) {
        setBooks(result.data.books);
        setShelves(result.data.shelves);
        setBookShelves(result.data.bookShelves);
      } else {
        setFeedback({ tone: 'error', message: result.message });
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function handleSelectSection(next: LibrarySection) {
    setSection(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'todos') {
      nextParams.delete('secao');
    } else {
      nextParams.set('secao', next);
    }
    setSearchParams(nextParams, { replace: true });
  }

  async function handleCreateShelf(name: string) {
    setCreatingShelf(true);
    setCreateShelfError(null);
    const result = await createShelf({ name });
    setCreatingShelf(false);

    if (!result.ok) {
      setCreateShelfError(result.message);
      return;
    }

    setShelves((prev) => insertShelfSorted(prev, result.data));
    setCreateShelfOpen(false);
    setFeedback({
      tone: 'success',
      message: `Prateleira "${result.data.name}" criada com sucesso.`,
    });
  }

  const currentSection = SECTION_BY_KEY[section];

  const booksById = useMemo(
    () => new Map(books.map((book) => [book.id, book])),
    [books],
  );

  const booksByShelfId = useMemo(() => {
    const map = new Map<string, Book[]>();
    for (const link of bookShelves) {
      const book = booksById.get(link.bookId);
      if (!book) continue;
      const list = map.get(link.shelfId);
      if (list) {
        list.push(book);
      } else {
        map.set(link.shelfId, [book]);
      }
    }
    return map;
  }, [bookShelves, booksById]);

  const counts = useMemo(
    () => ({
      todos: books.length,
      acervo: books.filter((book) => book.ownershipStatus === 'no_acervo').length,
      lista_de_desejos: books.filter((book) => book.ownershipStatus === 'lista_de_desejos').length,
      prateleiras: shelves.length,
    }),
    [books, shelves],
  );

  const visibleBooks = useMemo(() => {
    if (!currentSection.filter) return [];
    return books.filter(currentSection.filter);
  }, [books, currentSection]);

  const addBookLink = currentSection.addBookLink ?? '/adicionar?posse=no_acervo';

  function openCreateShelfModal() {
    setCreateShelfError(null);
    setCreateShelfOpen(true);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
            Biblioteca
          </h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-1">
            Todos os seus Livros, Acervo, Lista de desejos, Prateleiras e Séries.
          </p>
        </div>

        {section === 'prateleiras' ? (
          <button
            type="button"
            onClick={openCreateShelfModal}
            className="soft-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13.5px] self-start sm:self-auto cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" strokeWidth={2.2} />
            <span>Nova Prateleira</span>
          </button>
        ) : (
          <Link
            to={addBookLink}
            className="soft-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13.5px] self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" strokeWidth={2.4} />
            <span>Adicionar Livro</span>
          </Link>
        )}
      </header>

      {feedback && <StatusBanner tone={feedback.tone} message={feedback.message} />}

      <div
        role="tablist"
        aria-label="Recortes da Biblioteca"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {SECTION_LIST.map((item) => {
          const isActive = section === item.key;
          const count = item.key in counts ? counts[item.key as keyof typeof counts] : null;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectSection(item.key)}
              className={[
                'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap border transition-colors cursor-pointer',
                isActive
                  ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                  : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
              ].join(' ')}
            >
              <span>{item.label}</span>
              {count !== null && (
                <span
                  className={[
                    'text-[11.5px] px-1.5 py-0.5 rounded-full',
                    isActive
                      ? 'bg-white/75 text-[var(--accent-dark)]'
                      : 'bg-[var(--bg)] text-[var(--muted)]',
                  ].join(' ')}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {section === 'prateleiras' ? (
        <ShelvesSection
          shelves={shelves}
          booksByShelfId={booksByShelfId}
          loading={loading}
          onOpenCreate={openCreateShelfModal}
        />
      ) : !currentSection.filter ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <BookMarked className="w-5 h-5" strokeWidth={2} />
          </div>
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
            {currentSection.emptyTitle}
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
            {currentSection.emptyDescription}
          </p>
        </section>
      ) : loading ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="space-y-2 animate-pulse">
              <div className="aspect-[2/3] w-full rounded-[var(--radius-cover)] bg-[var(--soft)]" />
              <div className="h-3.5 w-3/4 rounded bg-[var(--soft)]" />
              <div className="h-3 w-1/2 rounded bg-[var(--soft)]/70" />
            </div>
          ))}
        </div>
      ) : visibleBooks.length === 0 ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <BookMarked className="w-5 h-5" strokeWidth={2} />
          </div>
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
            {currentSection.emptyTitle}
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
            {currentSection.emptyDescription}
          </p>
          <Link
            to={addBookLink}
            className="soft-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[14px] mt-5"
          >
            <Plus className="w-4 h-4" strokeWidth={2.4} />
            <span>Adicionar Livro</span>
          </Link>
        </section>
      ) : (
        <BookGrid books={visibleBooks} ariaLabel="Livros da Biblioteca" />
      )}

      {createShelfOpen && (
        <ShelfNameModal
          mode="create"
          busy={creatingShelf}
          errorMessage={createShelfError}
          onClose={() => setCreateShelfOpen(false)}
          onSubmit={handleCreateShelf}
        />
      )}
    </div>
  );
}
