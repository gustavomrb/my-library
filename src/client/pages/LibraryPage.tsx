import {
  BookMarked,
  FolderPlus,
  Heart,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { Book, OwnershipStatus } from '@shared/books';
import {
  buildLibrarySearchParams,
  collectLibraryGenres,
  countActiveFilters,
  createEmptyLibraryFilters,
  filterLibraryBooks,
  hasActiveFilters,
  parseLibrarySearchParams,
  sortLibraryBooks,
  type LibraryQueryState,
  type LibrarySection,
  type LibrarySortKey,
  type LibraryViewMode,
} from '@shared/library-query';
import type { Series, SeriesKnownVolume } from '@shared/series';
import type { BookShelf, Shelf } from '@shared/shelves';
import { BookCompactList } from '../components/BookCompactList';
import { BookGrid } from '../components/BookGrid';
import {
  DesktopFilterBar,
  MobileFiltersSheet,
  type ArrayFilterField,
  type ArrayFilterValue,
} from '../components/LibraryFiltersPanel';
import { LibraryViewControls } from '../components/LibraryViewControls';
import { PagesReadPanel } from '../components/PagesReadPanel';
import { SeriesSection } from '../components/SeriesSection';
import { ShelvesSection } from '../components/ShelvesSection';

const ShelfNameModal = lazy(() =>
  import('../components/ShelfModals').then((m) => ({ default: m.ShelfNameModal })),
);
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { useReturnScrollRestoration } from '../hooks/useReturnScrollRestoration';
import { useRovingTabs } from '../hooks/useRovingTabs';
import { useSync } from '../context/SyncContext';
import { fetchBootstrap } from '../lib/books-api';
import { peekReturnContext } from '../lib/library-context';
import { formatBookCount, insertShelfSorted } from '../lib/shelf-ui';
import { createShelf } from '../lib/shelves-api';

interface SectionConfig {
  key: LibrarySection;
  label: string;
  supportsBookList: boolean;
  emptyTitle: string;
  emptyDescription: string;
  defaultOwnership: OwnershipStatus;
}

const SECTION_LIST: SectionConfig[] = [
  {
    key: 'todos',
    label: 'Todos',
    supportsBookList: true,
    emptyTitle: 'Sua Biblioteca ainda está vazia',
    emptyDescription:
      'Quando você adicionar seus Livros, eles aparecerão aqui organizados por Situação de posse e Estado de leitura.',
    defaultOwnership: 'no_acervo',
  },
  {
    key: 'acervo',
    label: 'Acervo',
    supportsBookList: true,
    emptyTitle: 'Nenhum Livro no Acervo ainda',
    emptyDescription: 'Adicione os Livros que você já possui para consultá-los aqui.',
    defaultOwnership: 'no_acervo',
  },
  {
    key: 'lista_de_desejos',
    label: 'Lista de desejos',
    supportsBookList: true,
    emptyTitle: 'Sua Lista de desejos está vazia',
    emptyDescription:
      'Salve Livros que deseja adquirir ou ler no futuro na sua Lista de desejos.',
    defaultOwnership: 'lista_de_desejos',
  },
  {
    key: 'prateleiras',
    label: 'Prateleiras',
    supportsBookList: false,
    emptyTitle: 'Nenhuma Prateleira criada ainda',
    emptyDescription:
      'Crie suas próprias Prateleiras livres para organizar seus Livros do jeito que fizer sentido para você.',
    defaultOwnership: 'no_acervo',
  },
  {
    key: 'series',
    label: 'Séries',
    supportsBookList: false,
    emptyTitle: 'Nenhuma Série registrada ainda',
    emptyDescription:
      'Séries são criadas automaticamente ao vincular um Livro durante o cadastro ou na Ficha do Livro.',
    defaultOwnership: 'no_acervo',
  },
];

const SECTION_KEYS = SECTION_LIST.map((item) => item.key);

const SECTION_BY_KEY = Object.fromEntries(
  SECTION_LIST.map((item) => [item.key, item]),
) as Record<LibrarySection, SectionConfig>;

interface LibraryLocationState {
  statusMessage?: string;
}

function toggleArrayItem<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];
}

export function LibraryPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const locationState = location.state as LibraryLocationState | null;

  const queryState = useMemo(() => parseLibrarySearchParams(searchParams), [searchParams]);
  const { section, query, filters, sort, viewMode } = queryState;

  const { snapshot } = useSync();
  const [books, setBooks] = useState<Book[]>(() => snapshot?.books ?? []);
  const [shelves, setShelves] = useState<Shelf[]>(() => snapshot?.shelves ?? []);
  const [bookShelves, setBookShelves] = useState<BookShelf[]>(() => snapshot?.bookShelves ?? []);
  const [seriesList, setSeriesList] = useState<Series[]>(() => snapshot?.series ?? []);
  const [seriesKnownVolumes, setSeriesKnownVolumes] = useState<SeriesKnownVolume[]>(
    () => snapshot?.seriesKnownVolumes ?? [],
  );
  const [loading, setLoading] = useState(() => !snapshot);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(
    locationState?.statusMessage
      ? { tone: 'success', message: locationState.statusMessage }
      : null,
  );

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [createShelfOpen, setCreateShelfOpen] = useState(false);
  const [creatingShelf, setCreatingShelf] = useState(false);
  const [createShelfError, setCreateShelfError] = useState<string | null>(null);

  const { returnTo: currentReturnTo, onBookOpen: handleBookOpen } =
    useReturnScrollRestoration(loading);

  // If returning to /biblioteca without query params while a saved return context exists, restore it.
  useEffect(() => {
    if (location.search !== '') return;
    const saved = peekReturnContext(location.pathname);
    if (saved && saved.search) {
      setSearchParams(new URLSearchParams(saved.search), { replace: true });
    }
  }, [location.pathname, location.search, setSearchParams]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!snapshot) {
        setLoading(true);
      }
      const result = await fetchBootstrap();
      if (!active) return;
      if (result.ok) {
        setBooks(result.data.books);
        setShelves(result.data.shelves);
        setBookShelves(result.data.bookShelves);
        setSeriesList(result.data.series);
        setSeriesKnownVolumes(result.data.seriesKnownVolumes);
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

  const updateQueryState = useCallback(
    (updater: (prev: LibraryQueryState) => LibraryQueryState) => {
      const current = parseLibrarySearchParams(new URLSearchParams(window.location.search));
      const next = buildLibrarySearchParams(updater(current));
      setSearchParams(next, { replace: true });
    },
    [setSearchParams],
  );

  const handleSelectSection = useCallback(
    (nextSection: LibrarySection) => {
      updateQueryState((prev) => ({
        ...prev,
        section: nextSection,
        filters:
          nextSection === 'todos'
            ? prev.filters
            : { ...prev.filters, ownershipStatuses: [] },
      }));
    },
    [updateQueryState],
  );

  const { setTabRef, handleKeyDown: handleTablistKeyDown } = useRovingTabs({
    keys: SECTION_KEYS,
    activeKey: section,
    onSelect: handleSelectSection,
  });

  function handleQueryChange(nextQuery: string) {
    updateQueryState((prev) => ({ ...prev, query: nextQuery }));
  }

  function handleSortChange(nextSort: LibrarySortKey) {
    updateQueryState((prev) => ({ ...prev, sort: nextSort }));
  }

  function handleViewModeChange(nextMode: LibraryViewMode) {
    updateQueryState((prev) => ({ ...prev, viewMode: nextMode }));
  }

  function handleToggleFilter<K extends ArrayFilterField>(field: K, value: ArrayFilterValue<K>) {
    updateQueryState((prev) => ({
      ...prev,
      filters: {
        ...prev.filters,
        [field]: toggleArrayItem(prev.filters[field] as ArrayFilterValue<K>[], value),
      },
    }));
  }

  function handleToggleFavorites() {
    updateQueryState((prev) => ({
      ...prev,
      filters: {
        ...prev.filters,
        favoritesOnly: !prev.filters.favoritesOnly,
      },
    }));
  }

  function handleClearFiltersOnly() {
    updateQueryState((prev) => ({
      ...prev,
      filters: createEmptyLibraryFilters(),
    }));
  }

  function handleClearSearchAndFilters() {
    updateQueryState((prev) => ({
      ...prev,
      query: '',
      filters: createEmptyLibraryFilters(),
    }));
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
  const showOwnershipFilter = section === 'todos';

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

  const shelfIdsByBookId = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const link of bookShelves) {
      const set = map.get(link.bookId);
      if (set) {
        set.add(link.shelfId);
      } else {
        map.set(link.bookId, new Set([link.shelfId]));
      }
    }
    return map;
  }, [bookShelves]);

  const seriesNameById = useMemo(
    () => new Map(seriesList.map((item) => [item.id, item.name])),
    [seriesList],
  );

  const booksBySeriesId = useMemo(() => {
    const map = new Map<string, Book[]>();
    for (const book of books) {
      if (!book.seriesId) continue;
      const list = map.get(book.seriesId);
      if (list) {
        list.push(book);
      } else {
        map.set(book.seriesId, [book]);
      }
    }
    return map;
  }, [books]);

  const knownVolumesBySeriesId = useMemo(() => {
    const map = new Map<string, SeriesKnownVolume[]>();
    for (const volume of seriesKnownVolumes) {
      const list = map.get(volume.seriesId);
      if (list) {
        list.push(volume);
      } else {
        map.set(volume.seriesId, [volume]);
      }
    }
    return map;
  }, [seriesKnownVolumes]);

  const availableGenres = useMemo(() => collectLibraryGenres(books), [books]);

  const counts = useMemo(
    () => ({
      todos: books.length,
      acervo: books.filter((book) => book.ownershipStatus === 'no_acervo').length,
      lista_de_desejos: books.filter((book) => book.ownershipStatus === 'lista_de_desejos').length,
      prateleiras: shelves.length,
      series: seriesList.length,
    }),
    [books, shelves, seriesList],
  );

  const visibleBooks = useMemo(() => {
    if (!currentSection.supportsBookList) return [];
    const filtered = filterLibraryBooks(books, {
      section,
      query,
      filters,
      shelfIdsByBookId,
      seriesNameById,
    });
    return sortLibraryBooks(filtered, sort);
  }, [
    books,
    currentSection.supportsBookList,
    section,
    query,
    filters,
    shelfIdsByBookId,
    seriesNameById,
    sort,
  ]);

  const activeFilterCount = countActiveFilters(filters, showOwnershipFilter);
  const filtersActive = hasActiveFilters(filters, showOwnershipFilter);
  const trimmedQuery = query.trim();
  const hasSearchOrFilters = trimmedQuery.length > 0 || filtersActive;
  const sectionBaseCount =
    section === 'todos'
      ? counts.todos
      : section === 'acervo'
        ? counts.acervo
        : section === 'lista_de_desejos'
          ? counts.lista_de_desejos
          : 0;

  const addBookLink = `/adicionar?posse=${currentSection.defaultOwnership}`;
  const addSearchedBookLink = `/adicionar?q=${encodeURIComponent(trimmedQuery)}&posse=${currentSection.defaultOwnership}`;

  const sharedFilterBarProps = {
    filters,
    showOwnershipFilter,
    availableGenres,
    shelves,
    activeFilterCount,
    onToggleFilter: handleToggleFilter,
    onClearFilters: handleClearFiltersOnly,
  };

  function openCreateShelfModal() {
    setCreateShelfError(null);
    setCreateShelfOpen(true);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
            Biblioteca
          </h1>
          <p className="text-[14px] text-[var(--muted)] mt-1">
            Todos os seus Livros, Acervo, Lista de desejos, Prateleiras e Séries.
          </p>
        </div>

        {section === 'prateleiras' ? (
          <button
            type="button"
            onClick={openCreateShelfModal}
            className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] self-start sm:self-auto cursor-pointer"
          >
            <FolderPlus aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
            <span>Nova Prateleira</span>
          </button>
        ) : (
          <Link
            to={addBookLink}
            className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] self-start sm:self-auto"
          >
            <Plus aria-hidden="true" className="w-4 h-4" strokeWidth={2.4} />
            <span>Adicionar Livro</span>
          </Link>
        )}
      </header>

      {!loading && <PagesReadPanel books={books} returnTo={currentReturnTo} />}

      {feedback && <StatusBanner tone={feedback.tone} message={feedback.message} />}

      <div
        role="tablist"
        aria-label="Recortes da Biblioteca"
        onKeyDown={handleTablistKeyDown}
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {SECTION_LIST.map((item) => {
          const isActive = section === item.key;
          const count = item.key in counts ? counts[item.key as keyof typeof counts] : null;
          return (
            <button
              key={item.key}
              ref={setTabRef(item.key)}
              id={`library-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`library-tabpanel-${item.key}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => handleSelectSection(item.key)}
              className={[
                'inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap border transition-colors cursor-pointer',
                isActive
                  ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                  : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
              ].join(' ')}
            >
              <span>{item.label}</span>
              {count !== null && (
                <span
                  className={[
                    'text-[12px] px-1.5 py-0.5 rounded-full tabular-nums',
                    isActive
                      ? 'bg-[var(--surface)]/75 text-[var(--accent-dark)]'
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

      <div
        role="tabpanel"
        id={`library-tabpanel-${section}`}
        aria-labelledby={`library-tab-${section}`}
        tabIndex={0}
        className="space-y-5 rounded-2xl focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-4"
      >
      {currentSection.supportsBookList && (
        <div className="space-y-3">
          {/* Busca instantânea + Favoritos 1 toque + Filtros (mobile) + Ordenação & Grade/Lista */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={2}
                />
                <input
                  type="search"
                  aria-label="Buscar na Biblioteca"
                  value={query}
                  onChange={(event) => handleQueryChange(event.target.value)}
                  placeholder="Buscar por título, Autor, Série ou ISBN..."
                  className="soft-input !pl-10 !pr-12 md:!pr-9 !py-0 h-11 md:h-9 text-[14px]"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    onClick={() => handleQueryChange('')}
                    className="w-11 h-11 md:w-7 md:h-7 rounded-full text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center absolute right-0 md:right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X aria-hidden="true" className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                aria-label="Favoritos"
                aria-pressed={filters.favoritesOnly}
                onClick={handleToggleFavorites}
                className={[
                  'h-11 min-w-[44px] md:h-9 md:min-w-0 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold border transition-colors shrink-0 cursor-pointer shadow-[var(--shadow-sm)]',
                  filters.favoritesOnly
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/35'
                    : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border-strong)] hover:bg-[var(--bg)]',
                ].join(' ')}
              >
                <Heart
                  aria-hidden="true"
                  className={['w-4 h-4', filters.favoritesOnly ? 'fill-current' : ''].join(' ')}
                  strokeWidth={2}
                />
                <span className="hidden sm:inline">Favoritos</span>
              </button>

              <button
                type="button"
                aria-label="Filtros"
                onClick={() => setMobileFiltersOpen(true)}
                className={[
                  'md:hidden h-11 px-3.5 rounded-xl inline-flex items-center gap-1.5 text-[13px] font-semibold border transition-colors shrink-0 cursor-pointer shadow-[var(--shadow-sm)]',
                  activeFilterCount > 0
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/35'
                    : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border-strong)] hover:bg-[var(--bg)]',
                ].join(' ')}
              >
                <SlidersHorizontal aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
                <span>Filtros</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[12px] leading-none tabular-nums bg-[var(--surface)]/80 text-[var(--accent-dark)]">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between lg:justify-end gap-2">
              <LibraryViewControls
                sort={sort}
                onSortChange={handleSortChange}
                viewMode={viewMode}
                onViewModeChange={handleViewModeChange}
              />
            </div>
          </div>

          <DesktopFilterBar {...sharedFilterBarProps} />

          {!loading && hasSearchOrFilters && visibleBooks.length > 0 && (
            <p className="text-[12px] text-[var(--muted)] tabular-nums">
              Exibindo <strong className="text-[var(--ink-2)]">{formatBookCount(visibleBooks.length)}</strong>
              {trimmedQuery ? ` para "${trimmedQuery}"` : ''}.
            </p>
          )}
        </div>
      )}

      {section === 'prateleiras' ? (
        <ShelvesSection
          shelves={shelves}
          booksByShelfId={booksByShelfId}
          loading={loading}
          onOpenCreate={openCreateShelfModal}
        />
      ) : section === 'series' ? (
        <SeriesSection
          seriesList={seriesList}
          booksBySeriesId={booksBySeriesId}
          knownVolumesBySeriesId={knownVolumesBySeriesId}
          loading={loading}
        />
      ) : !currentSection.supportsBookList ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <BookMarked aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
          </div>
          <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
            {currentSection.emptyTitle}
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
            {currentSection.emptyDescription}
          </p>
        </section>
      ) : loading ? (
        <div aria-busy="true" className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="space-y-2 animate-pulse">
              <div className="aspect-[2/3] w-full rounded-[var(--radius-cover)] bg-[var(--soft)]" />
              <div className="h-3.5 w-3/4 rounded bg-[var(--soft)]" />
              <div className="h-3 w-1/2 rounded bg-[var(--soft)]/70" />
            </div>
          ))}
        </div>
      ) : visibleBooks.length === 0 ? (
        hasSearchOrFilters ? (
          <section
            aria-label="Nenhum Livro encontrado"
            className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
              <Search aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
            </div>
            <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
              Nenhum Livro encontrado
            </h2>
            <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[46ch]">
              {trimmedQuery
                ? `Não encontramos Livros para "${trimmedQuery}" com os filtros atuais.`
                : 'Nenhum Livro corresponde à combinação atual de filtros.'}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleClearSearchAndFilters}
                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
              >
                <RotateCcw aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
                <span>Limpar filtros</span>
              </button>

              {section !== 'todos' && (
                <button
                  type="button"
                  onClick={() => handleSelectSection('todos')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border-strong)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                >
                  <BookMarked aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
                  <span>Buscar em toda a Biblioteca</span>
                </button>
              )}

              {trimmedQuery.length > 0 && (
                <Link
                  to={addSearchedBookLink}
                  className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px]"
                >
                  <Plus aria-hidden="true" className="w-4 h-4" strokeWidth={2.4} />
                  <span>{`Adicionar '${trimmedQuery}' à Biblioteca`}</span>
                </Link>
              )}
            </div>
          </section>
        ) : sectionBaseCount === 0 ? (
          <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
              <BookMarked aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
            </div>
            <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
              {currentSection.emptyTitle}
            </h2>
            <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
              {currentSection.emptyDescription}
            </p>
            <Link
              to={addBookLink}
              className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[14px] mt-5"
            >
              <Plus aria-hidden="true" className="w-4 h-4" strokeWidth={2.4} />
              <span>Adicionar Livro</span>
            </Link>
          </section>
        ) : null
      ) : viewMode === 'lista' ? (
        <BookCompactList
          books={visibleBooks}
          ariaLabel="Livros da Biblioteca"
          returnTo={currentReturnTo}
          onBookOpen={handleBookOpen}
        />
      ) : (
        <BookGrid
          books={visibleBooks}
          ariaLabel="Livros da Biblioteca"
          returnTo={currentReturnTo}
          onBookOpen={handleBookOpen}
        />
      )}
      </div>

      <MobileFiltersSheet
        open={mobileFiltersOpen}
        resultCount={visibleBooks.length}
        onClose={() => setMobileFiltersOpen(false)}
        onToggleFavorites={handleToggleFavorites}
        {...sharedFilterBarProps}
      />

      {createShelfOpen && (
        <Suspense fallback={null}>
          <ShelfNameModal
            mode="create"
            busy={creatingShelf}
            errorMessage={createShelfError}
            onClose={() => setCreateShelfOpen(false)}
            onSubmit={handleCreateShelf}
          />
        </Suspense>
      )}
    </div>
  );
}
