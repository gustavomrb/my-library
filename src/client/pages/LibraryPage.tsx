import { BookMarked, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { Book } from '@shared/books';
import { BookCover } from '../components/BookCover';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { fetchBootstrap } from '../lib/books-api';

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
    emptyTitle: 'Prateleiras em breve',
    emptyDescription:
      'A organização por Prateleiras personalizadas será habilitada nas próximas entregas.',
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

interface LibraryLocationState {
  statusMessage?: string;
}

export function LibraryPage() {
  const location = useLocation();
  const locationState = location.state as LibraryLocationState | null;

  const [section, setSection] = useState<LibrarySection>('todos');
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(
    locationState?.statusMessage
      ? { tone: 'success', message: locationState.statusMessage }
      : null,
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const result = await fetchBootstrap();
      if (!active) return;
      if (result.ok) {
        setBooks(result.data.books);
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

  const currentSection = SECTION_BY_KEY[section];

  const counts = useMemo(
    () => ({
      todos: books.length,
      acervo: books.filter((book) => book.ownershipStatus === 'no_acervo').length,
      lista_de_desejos: books.filter((book) => book.ownershipStatus === 'lista_de_desejos').length,
    }),
    [books],
  );

  const visibleBooks = useMemo(() => {
    if (!currentSection.filter) return [];
    return books.filter(currentSection.filter);
  }, [books, currentSection]);

  const addBookLink = currentSection.addBookLink ?? '/adicionar?posse=no_acervo';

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

        <Link
          to={addBookLink}
          className="soft-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13.5px] self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" strokeWidth={2.4} />
          <span>Adicionar Livro</span>
        </Link>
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
              onClick={() => setSection(item.key)}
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

      {!currentSection.filter ? (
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
        <ul
          aria-label="Livros da Biblioteca"
          className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5"
        >
          {visibleBooks.map((book) => (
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
      )}
    </div>
  );
}
