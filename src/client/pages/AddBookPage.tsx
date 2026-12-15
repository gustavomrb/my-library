import {
  ArrowLeft,
  BookCheck,
  Check,
  ExternalLink,
  PenLine,
  Search,
  Star,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  OWNERSHIP_STATUSES,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  type Book,
  type CoverSource,
  type OwnershipStatus,
} from '@shared/books';
import {
  findExistingLibraryBook,
  formatExternalRating,
  looksLikeIsbnQuery,
  normalizeIsbn,
  type ExternalBookMetadata,
  type SearchLangFilter,
} from '@shared/metadata';
import type { Shelf } from '@shared/shelves';
import { BookCover } from '../components/BookCover';
import {
  BookMetadataFields,
  createEmptyBookFormState,
  externalBookToFormState,
  parseBookFormState,
  type BookFormState,
} from '../components/BookMetadataFields';
import { ExternalBookResultCard } from '../components/ExternalBookResultCard';
import { ShelfSelector } from '../components/ShelfSelector';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { OWNERSHIP_PILL_STYLE } from '../lib/book-ui';
import { createBook, fetchBootstrap, searchExternalBooks } from '../lib/books-api';
import { insertShelfSorted } from '../lib/shelf-ui';
import { createShelf } from '../lib/shelves-api';

function resolveInitialOwnership(param: string | null): OwnershipStatus {
  if (param && (OWNERSHIP_STATUSES as readonly string[]).includes(param)) {
    return param as OwnershipStatus;
  }
  return 'no_acervo';
}

type AddMode = 'search' | 'confirm';

export function AddBookPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialOwnership = resolveInitialOwnership(searchParams.get('posse'));
  const initialQueryParam = searchParams.get('q')?.trim() ?? '';
  const initialManualMode = searchParams.get('modo') === 'manual';

  const [mode, setMode] = useState<AddMode>(initialManualMode ? 'confirm' : 'search');
  const [query, setQuery] = useState(initialQueryParam);
  const [lang, setLang] = useState<SearchLangFilter>('pt');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [results, setResults] = useState<ExternalBookMetadata[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [libraryBooks, setLibraryBooks] = useState<Book[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [selectedShelfIds, setSelectedShelfIds] = useState<string[]>([]);

  const [selectedExternal, setSelectedExternal] = useState<ExternalBookMetadata | null>(null);
  const [useExternalCover, setUseExternalCover] = useState(true);
  const [manualPrefilledIsbn, setManualPrefilledIsbn] = useState(false);
  const [form, setForm] = useState<BookFormState>(() =>
    createEmptyBookFormState(initialOwnership),
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(null);

  const searchRequestIdRef = useRef(0);

  useEffect(() => {
    let active = true;
    async function loadLibraryContext() {
      const result = await fetchBootstrap();
      if (!active || !result.ok) return;
      setLibraryBooks(result.data.books);
      setShelves(result.data.shelves);
    }
    void loadLibraryContext();
    return () => {
      active = false;
    };
  }, []);

  const executeSearch = useCallback(async (term: string, nextLang: SearchLangFilter) => {
    const trimmed = term.trim();
    if (!trimmed) {
      setSearchError('Digite um título, Autor ou ISBN para buscar.');
      return;
    }

    const requestId = ++searchRequestIdRef.current;
    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    setLastSearchedQuery(trimmed);

    const response = await searchExternalBooks(trimmed, nextLang);
    if (requestId !== searchRequestIdRef.current) return;

    setSearching(false);
    if (!response.ok) {
      setResults([]);
      setSearchError(response.message);
      return;
    }

    setResults(response.data.results);
  }, []);

  useEffect(() => {
    if (initialQueryParam && !initialManualMode) {
      void executeSearch(initialQueryParam, 'pt');
    }
  }, [executeSearch, initialManualMode, initialQueryParam]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void executeSearch(query, lang);
  }

  function handleChangeLang(nextLang: SearchLangFilter) {
    if (nextLang === lang) return;
    setLang(nextLang);
    if (hasSearched && query.trim()) {
      void executeSearch(query, nextLang);
    }
  }

  function openManualForm(prefillTerm?: string) {
    const term = (prefillTerm ?? query).trim();
    const base = createEmptyBookFormState(initialOwnership);
    let isIsbnPrefill = false;

    if (term) {
      if (looksLikeIsbnQuery(term)) {
        base.isbn = normalizeIsbn(term) ?? term;
        isIsbnPrefill = true;
      } else {
        base.title = term;
      }
    }

    setSelectedExternal(null);
    setUseExternalCover(false);
    setManualPrefilledIsbn(isIsbnPrefill);
    setForm(base);
    setFeedback(null);
    setMode('confirm');
  }

  function handleSelectExternalResult(candidate: ExternalBookMetadata) {
    setSelectedExternal(candidate);
    setUseExternalCover(Boolean(candidate.coverUrl));
    setManualPrefilledIsbn(false);
    setForm(externalBookToFormState(candidate, initialOwnership));
    setFeedback(null);
    setMode('confirm');
  }

  function handleBackToSearch() {
    setFeedback(null);
    setMode('search');
  }

  function handleToggleShelf(shelfId: string) {
    setSelectedShelfIds((prev) =>
      prev.includes(shelfId) ? prev.filter((id) => id !== shelfId) : [...prev, shelfId],
    );
  }

  async function handleCreateInlineShelf(name: string) {
    const result = await createShelf({ name });
    if (!result.ok) {
      return { ok: false, error: result.message };
    }
    setShelves((prev) => insertShelfSorted(prev, result.data));
    setSelectedShelfIds((prev) =>
      prev.includes(result.data.id) ? prev : [...prev, result.data.id],
    );
    return { ok: true };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const parsed = parseBookFormState(form);
    if (!parsed.ok) {
      setFeedback({ tone: 'error', message: parsed.message });
      return;
    }

    const coverUrl =
      selectedExternal && useExternalCover && selectedExternal.coverUrl
        ? selectedExternal.coverUrl
        : null;
    const coverSource: CoverSource = coverUrl ? 'external' : 'typographic';

    setSaving(true);
    const result = await createBook({
      ...parsed.data,
      shelfIds: selectedShelfIds,
      coverUrl,
      coverSource,
      externalRating: selectedExternal?.externalRating ?? null,
      externalRatingsCount: selectedExternal?.externalRatingsCount ?? null,
    });
    setSaving(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    navigate(`/livros/${result.data.id}`, {
      replace: true,
      state: { statusMessage: 'Livro adicionado à Biblioteca.' },
    });
  }

  const effectiveCoverUrl =
    selectedExternal && useExternalCover ? selectedExternal.coverUrl : null;
  const effectiveCoverSource: CoverSource = effectiveCoverUrl ? 'external' : 'typographic';

  return (
    <div className="space-y-6 max-w-[760px]">
      <header className="space-y-2">
        {mode === 'confirm' ? (
          <button
            type="button"
            onClick={handleBackToSearch}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar para busca</span>
          </button>
        ) : (
          <Link
            to="/biblioteca"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar para Biblioteca</span>
          </Link>
        )}

        <div>
          <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
            {mode === 'search'
              ? 'Adicionar Livro'
              : selectedExternal
                ? 'Confirmar Livro'
                : 'Cadastro manual'}
          </h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-1">
            {mode === 'search'
              ? 'Busque por título, Autor ou ISBN nas bases externas ou cadastre manualmente.'
              : selectedExternal
                ? 'Revise os dados pré-preenchidos, ajuste posse, Formatos ou Gêneros e salve.'
                : 'Informe ao menos o título e um Autor. Todos os demais campos são opcionais.'}
          </p>
        </div>
      </header>

      {feedback && <StatusBanner tone={feedback.tone} message={feedback.message} />}

      {mode === 'search' ? (
        <div className="space-y-5">
          {/* Barra de busca + alternador de idioma + cadastro manual */}
          <section
            aria-label="Busca externa de Livros"
            className="soft-card rounded-[22px] p-4 sm:p-6 space-y-4"
          >
            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={2}
                />
                <input
                  id="external-search-input"
                  type="search"
                  aria-label="Buscar por título, Autor ou ISBN"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ex.: Torto Arado, Clarice Lispector ou 9788535914849"
                  className="soft-input !pl-10"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="soft-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[14px] shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" strokeWidth={2.2} />
                <span>{searching ? 'Buscando...' : 'Buscar'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div
                role="group"
                aria-label="Idioma da busca"
                className="inline-flex items-center gap-1.5"
              >
                <button
                  type="button"
                  aria-pressed={lang === 'pt'}
                  onClick={() => handleChangeLang('pt')}
                  className={[
                    'px-3 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer',
                    lang === 'pt'
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
                  ].join(' ')}
                >
                  Português
                </button>
                <button
                  type="button"
                  aria-pressed={lang === 'all'}
                  onClick={() => handleChangeLang('all')}
                  className={[
                    'px-3 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer',
                    lang === 'all'
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
                  ].join(' ')}
                >
                  Todos os idiomas
                </button>
              </div>

              <button
                type="button"
                onClick={() => openManualForm()}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-dark)] hover:text-[var(--accent)] transition-colors cursor-pointer"
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>Cadastrar manualmente</span>
              </button>
            </div>
          </section>

          {/* Estados da busca externa */}
          {searching && (
            <div aria-busy="true" className="space-y-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="soft-card rounded-[20px] p-4 flex items-start gap-4 animate-pulse"
                >
                  <div className="w-[56px] aspect-[2/3] rounded-[var(--radius-cover)] bg-[var(--soft)] shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-2/3 rounded bg-[var(--soft)]" />
                    <div className="h-3.5 w-1/3 rounded bg-[var(--soft)]/70" />
                    <div className="h-3 w-1/2 rounded bg-[var(--soft)]/60" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!searching && searchError && (
            <section className="space-y-3">
              <StatusBanner tone="error" message={searchError} />
              <div className="soft-card rounded-[22px] p-5 sm:p-6 text-center space-y-3">
                <p className="text-[14px] text-[var(--muted)]">
                  Você pode registrar este Livro agora mesmo sem depender das bases externas.
                </p>
                <button
                  type="button"
                  onClick={() => openManualForm(lastSearchedQuery || query)}
                  className="soft-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[13.5px] cursor-pointer"
                >
                  <PenLine className="w-4 h-4" />
                  <span>Cadastrar manualmente</span>
                </button>
              </div>
            </section>
          )}

          {!searching && !searchError && hasSearched && results.length === 0 && (
            <section className="soft-card rounded-[22px] p-6 sm:p-7 text-center space-y-3">
              <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
                Nenhum resultado encontrado
              </h2>
              <p className="text-[14px] text-[var(--muted)] max-w-[46ch] mx-auto">
                Não encontramos correspondências nas bases para &ldquo;{lastSearchedQuery}&rdquo;
                {lang === 'pt'
                  ? ' em português. Você pode tentar em Todos os idiomas ou cadastrar manualmente.'
                  : '. Você pode cadastrar este Livro manualmente agora mesmo.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {lang === 'pt' && (
                  <button
                    type="button"
                    onClick={() => handleChangeLang('all')}
                    className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
                  >
                    Tentar em Todos os idiomas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openManualForm(lastSearchedQuery)}
                  className="soft-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[13.5px] cursor-pointer"
                >
                  <PenLine className="w-4 h-4" />
                  <span>Cadastrar manualmente</span>
                </button>
              </div>
            </section>
          )}

          {!searching && !searchError && results.length > 0 && (
            <section aria-label="Resultados encontrados" className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-[13px] font-medium text-[var(--muted)]">
                  {results.length === 1
                    ? '1 resultado encontrado'
                    : `${results.length} resultados encontrados`}
                </p>
              </div>

              <ul aria-label="Resultados da busca externa" className="space-y-3">
                {results.map((candidate) => {
                  const existing = findExistingLibraryBook(candidate, libraryBooks);
                  return (
                    <li key={`${candidate.provider}:${candidate.externalId}`}>
                      <ExternalBookResultCard
                        candidate={candidate}
                        badge={
                          existing ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[var(--accent-tint)] text-[var(--accent-dark)] border border-[var(--accent)]/25">
                                <BookCheck className="w-3.5 h-3.5" />
                                <span>Já na Biblioteca</span>
                              </span>
                              <span
                                className={[
                                  'px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold border',
                                  OWNERSHIP_PILL_STYLE[existing.ownershipStatus],
                                ].join(' ')}
                              >
                                {OWNERSHIP_STATUS_LABELS[existing.ownershipStatus]}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)]">
                                {READING_STATUS_LABELS[existing.readingStatus]}
                              </span>
                            </div>
                          ) : null
                        }
                        actions={
                          existing ? (
                            <>
                              <Link
                                to={`/livros/${existing.id}`}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Abrir na Biblioteca</span>
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleSelectExternalResult(candidate)}
                                className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                              >
                                Escolher mesmo assim
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSelectExternalResult(candidate)}
                              className="soft-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-[13px] cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
                              <span>Escolher</span>
                            </button>
                          )
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="soft-card rounded-[22px] p-5 sm:p-7 space-y-6"
        >
          {selectedExternal && (
            <div className="flex items-start gap-4 pb-5 border-b border-[var(--border)]">
              <div className="w-[68px] sm:w-[78px] shrink-0">
                <BookCover
                  title={form.title || selectedExternal.title}
                  authors={
                    form.authors.filter(Boolean).length > 0
                      ? form.authors.filter(Boolean)
                      : selectedExternal.authors
                  }
                  coverUrl={effectiveCoverUrl}
                  coverSource={effectiveCoverSource}
                  compact
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)]">
                  <span>Dados preenchidos das bases externas</span>
                </div>
                {selectedExternal.externalRating !== null && (
                  <p className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--star)] ml-2">
                    <Star className="w-3.5 h-3.5" fill="var(--star)" stroke="var(--star)" />
                    <span>
                      Média externa: {formatExternalRating(selectedExternal.externalRating)}
                      {selectedExternal.externalRatingsCount
                        ? ` (${selectedExternal.externalRatingsCount.toLocaleString('pt-BR')})`
                        : ''}
                    </span>
                  </p>
                )}
                <p className="text-[12.5px] text-[var(--muted)]">
                  Você pode editar qualquer campo abaixo antes de salvar na sua Biblioteca.
                </p>
                {selectedExternal.coverUrl && (
                  <button
                    type="button"
                    onClick={() => setUseExternalCover((prev) => !prev)}
                    className="text-[12px] font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
                  >
                    {useExternalCover
                      ? 'Usar capa tipográfica em vez da capa externa'
                      : 'Usar capa externa novamente'}
                  </button>
                )}
              </div>
            </div>
          )}

          <BookMetadataFields
            key={selectedExternal ? `ext-${selectedExternal.externalId}` : `manual-${manualPrefilledIsbn}`}
            value={form}
            onChange={setForm}
            collapsibleDetails={true}
            defaultDetailsOpen={manualPrefilledIsbn}
            idPrefix="add-book"
          />

          <fieldset className="space-y-2.5 pt-2 border-t border-[var(--border)]">
            <legend className="text-[13px] font-semibold text-[var(--ink-2)]">
              Prateleiras{' '}
              <span className="font-normal text-[var(--muted)]">
                (opcional, múltipla escolha)
              </span>
            </legend>
            <ShelfSelector
              shelves={shelves}
              selectedIds={selectedShelfIds}
              busy={saving}
              onToggle={handleToggleShelf}
              onCreateShelf={handleCreateInlineShelf}
              idPrefix="add-book"
            />
          </fieldset>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={handleBackToSearch}
              className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={saving}
              className="soft-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[14px] cursor-pointer"
            >
              <Check className="w-4 h-4" strokeWidth={2.5} />
              <span>{saving ? 'Salvando...' : 'Salvar Livro'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
