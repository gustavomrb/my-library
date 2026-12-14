import { BookMarked, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  type Book,
  type OwnershipStatus,
} from '@shared/books';
import { BookCover } from '../components/BookCover';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { fetchBootstrap } from '../lib/books-api';

type LibrarySection = 'todos' | 'acervo' | 'lista_de_desejos' | 'prateleiras' | 'series';

const SECTIONS: { key: LibrarySection; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'acervo', label: 'Acervo' },
  { key: 'lista_de_desejos', label: 'Lista de desejos' },
  { key: 'prateleiras', label: 'Prateleiras' },
  { key: 'series', label: 'Séries' },
];

const OWNERSHIP_BADGE_STYLE: Record<OwnershipStatus, string> = {
  no_acervo: 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)]',
  lista_de_desejos: 'bg-[var(--desejos-bg)] text-[var(--desejos-fg)]',
  nao_possuo: 'bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)]',
};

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

  const counts = useMemo(() => {
    let acervo = 0;
    let listaDeDesejos = 0;
    for (const book of books) {
      if (book.ownershipStatus === 'no_acervo') acervo += 1;
      if (book.ownershipStatus === 'lista_de_desejos') listaDeDesejos += 1;
    }
    return {
      todos: books.length,
      acervo,
      lista_de_desejos: listaDeDesejos,
    };
  }, [books]);

  const visibleBooks = useMemo(() => {
    if (section === 'acervo') {
      return books.filter((book) => book.ownershipStatus === 'no_acervo');
    }
    if (section === 'lista_de_desejos') {
      return books.filter((book) => book.ownershipStatus === 'lista_de_desejos');
    }
    return books;
  }, [books, section]);

  const addBookLink =
    section === 'lista_de_desejos'
      ? '/adicionar?posse=lista_de_desejos'
      : '/adicionar?posse=no_acervo';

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

      <div role="tablist" aria-label="Recortes da Biblioteca" className="flex items-center gap-2 overflow-x-auto pb-1">
        {SECTIONS.map((item) => {
          const isActive = section === item.key;
          const count =
            item.key === 'todos'
              ? counts.todos
              : item.key === 'acervo'
                ? counts.acervo
                : item.key === 'lista_de_desejos'
                  ? counts.lista_de_desejos
                  : null;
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

      {section === 'prateleiras' || section === 'series' ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <BookMarked className="w-5 h-5" strokeWidth={2} />
          </div>
          <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
            {section === 'prateleiras' ? 'Prateleiras em breve' : 'Séries em breve'}
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
            {section === 'prateleiras'
              ? 'A organização por Prateleiras personalizadas será habilitada nas próximas entregas.'
              : 'O acompanhamento de Séries e volumes conhecidos será habilitado nas próximas entregas.'}
          </p>
        </section>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
          {Array.from({ length: 4 }).map((_, index) => (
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
            {section === 'acervo'
              ? 'Nenhum Livro no Acervo ainda'
              : section === 'lista_de_desejos'
                ? 'Sua Lista de desejos está vazia'
                : 'Sua Biblioteca ainda está vazia'}
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
            {section === 'acervo'
              ? 'Adicione os Livros que você já possui para consultá-los aqui.'
              : section === 'lista_de_desejos'
                ? 'Salve Livros que deseja adquirir ou ler no futuro na sua Lista de desejos.'
                : 'Quando você adicionar seus Livros, eles aparecerão aqui organizados por Situação de posse e Estado de leitura.'}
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
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5"
        >
          {visibleBooks.map((book) => (
            <li key={book.id}>
              <Link
                to={`/livros/${book.id}`}
                className="group block space-y-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-2xl"
              >
                <div className="transition-transform duration-150 group-hover:-translate-y-0.5">
                  <BookCover
                    title={book.title}
                    authors={book.authors}
                    coverUrl={book.coverUrl}
                    coverSource={book.coverSource}
                    size="md"
                  />
                </div>

                <div className="space-y-1 px-0.5">
                  <h2 className="font-display text-[14px] font-bold leading-snug text-[var(--ink)] line-clamp-2 group-hover:text-[var(--accent-dark)] transition-colors">
                    {book.title}
                  </h2>
                  <p className="text-[12.5px] text-[var(--muted)] line-clamp-1">
                    {book.authors.join(', ')}
                  </p>
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {section === 'todos' && (
                      <span
                        className={[
                          'px-2 py-0.5 rounded-full text-[11px] font-semibold',
                          OWNERSHIP_BADGE_STYLE[book.ownershipStatus],
                        ].join(' ')}
                      >
                        {OWNERSHIP_STATUS_LABELS[book.ownershipStatus]}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--soft)]/80 text-[var(--ink-2)]">
                      {READING_STATUS_LABELS[book.readingStatus]}
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
