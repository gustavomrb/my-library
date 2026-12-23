import { ArrowLeft, Check, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { deduplicateStrings, type Book, type UpdateBookInput } from '@shared/books';
import {
  formatExternalRating,
  formatMetadataProviderLabel,
  normalizeIsbn,
  workAndEditionToExternalBook,
  type ExternalBookMetadata,
  type ExternalEdition,
  type ExternalWork,
  type ExternalWorkSearchResult,
  type MetadataProvider,
  type SearchLangFilter,
} from '@shared/metadata';
import { useSync } from '../context/SyncContext';
import {
  fetchWorkEditions,
  lookupExternalBookByIsbn,
  searchExternalBooks,
} from '../lib/books-api';
import { useExternalCandidateSelection } from '../lib/use-external-candidate-selection';
import { BookCover } from './BookCover';
import { Dialog } from './Dialog';
import { EditionSelector } from './EditionSelector';
import {
  ExternalRatingBadge,
  ExternalWorkResultCard,
  SearchLanguageToggle,
} from './ExternalBookResultCard';
import { StatusBanner } from './StatusBanner';

interface EnrichBookModalProps {
  book: Book;
  busy: boolean;
  onClose: () => void;
  onApply: (patch: UpdateBookInput) => Promise<boolean>;
}

type ModalStep = 'search' | 'editions' | 'fields';

type EditionFieldKey =
  | 'title'
  | 'cover'
  | 'synopsis'
  | 'totalPages'
  | 'genres'
  | 'externalRating'
  | 'publisher'
  | 'publishedYear'
  | 'language'
  | 'isbn';

interface EditionFieldOptionDescriptor {
  key: EditionFieldKey;
  label: string;
  description: string;
  defaultChecked: boolean;
  applyToPatch: (patch: UpdateBookInput) => void;
}

interface IsbnContextState {
  isbn: string;
  keepCurrentIsbn: boolean;
  viaShortcut: boolean;
}

interface EditionsSessionState {
  work: ExternalWork;
  providersUsed: MetadataProvider[];
  editions: ExternalEdition[];
  fallbackEdition: ExternalEdition;
  lang: SearchLangFilter;
  selectedEditionId: string;
  loading: boolean;
  notice: string | null;
  degraded: boolean;
  cameFromSearch: boolean;
}

function shouldEmphasizeTitleAuthorShortcut(
  work: ExternalWork,
  editions: readonly ExternalEdition[],
): boolean {
  if (work.provider !== 'hardcover') return true;
  if (work.externalRatingsCount === 0 && (work.editionsCount ?? editions.length) <= 2) {
    return true;
  }
  if (work.externalRating === null) return true;
  if (!work.synopsis && editions.length <= 1) return true;
  return false;
}

function buildEditionFieldOptions(
  book: Book,
  candidate: ExternalBookMetadata,
  options: { keepCurrentIsbn: boolean },
): EditionFieldOptionDescriptor[] {
  const fields: EditionFieldOptionDescriptor[] = [];

  const currentTitle = book.title.trim();
  const nextTitle = candidate.title.trim();
  if (nextTitle && nextTitle !== currentTitle) {
    fields.push({
      key: 'title',
      label: 'Título',
      description: `${currentTitle} → ${nextTitle}`,
      defaultChecked: false,
      applyToPatch: (patch) => {
        patch.title = nextTitle;
      },
    });
  }

  if (candidate.coverUrl) {
    const coverUrl = candidate.coverUrl;
    fields.push({
      key: 'cover',
      label: 'Capa',
      description:
        book.coverUrl && book.coverSource !== 'typographic'
          ? 'Substituir capa atual pela capa da Edição selecionada'
          : 'Preencher capa da Edição selecionada',
      defaultChecked: !book.coverUrl || book.coverSource === 'typographic',
      applyToPatch: (patch) => {
        patch.coverUrl = coverUrl;
        patch.coverSource = 'external';
      },
    });
  }

  if (candidate.synopsis) {
    const synopsis = candidate.synopsis;
    fields.push({
      key: 'synopsis',
      label: 'Sinopse',
      description: synopsis,
      defaultChecked: !book.synopsis,
      applyToPatch: (patch) => {
        patch.synopsis = synopsis;
      },
    });
  }

  if (candidate.totalPages !== null) {
    const totalPages = candidate.totalPages;
    fields.push({
      key: 'totalPages',
      label: `Total de páginas (${totalPages})`,
      description:
        book.totalPages !== null && book.totalPages !== totalPages
          ? `${book.totalPages} → ${totalPages} páginas`
          : book.totalPages !== null
            ? `Atual: ${book.totalPages} páginas`
            : 'Preencher total de páginas do Livro',
      defaultChecked: book.totalPages === null,
      applyToPatch: (patch) => {
        patch.totalPages = totalPages;
      },
    });
  }

  if (candidate.genres.length > 0) {
    fields.push({
      key: 'genres',
      label: `Gêneros (${candidate.genres.join(', ')})`,
      description: 'Mescla com seus Gêneros atuais sem remover Gêneros personalizados.',
      defaultChecked: true,
      applyToPatch: (patch) => {
        patch.genres = deduplicateStrings([...book.genres, ...candidate.genres]);
      },
    });
  }

  if (candidate.externalRating !== null) {
    const externalRating = candidate.externalRating;
    const externalRatingsCount = candidate.externalRatingsCount;
    const externalRatingSource = candidate.externalRatingSource;
    const sourceLabel = formatMetadataProviderLabel(externalRatingSource);
    const detailsParts = [
      formatExternalRating(externalRating),
      externalRatingsCount ? `${externalRatingsCount.toLocaleString('pt-BR')} votos` : null,
      sourceLabel,
    ].filter(Boolean);
    fields.push({
      key: 'externalRating',
      label: `Média externa (${detailsParts.join(' · ')})`,
      description: 'Referência pública externa, separada da sua Avaliação pessoal.',
      defaultChecked: true,
      applyToPatch: (patch) => {
        patch.externalRating = externalRating;
        patch.externalRatingsCount = externalRatingsCount;
        patch.externalRatingSource = externalRatingSource;
      },
    });
  }

  const currentPublisher = book.publisher?.trim() || null;
  const nextPublisher = candidate.publisher?.trim() || null;
  if (nextPublisher && nextPublisher !== currentPublisher) {
    fields.push({
      key: 'publisher',
      label: 'Editora',
      description: currentPublisher
        ? `${currentPublisher} → ${nextPublisher}`
        : `Preencher: ${nextPublisher}`,
      defaultChecked: !currentPublisher,
      applyToPatch: (patch) => {
        patch.publisher = nextPublisher;
      },
    });
  }

  if (candidate.publishedYear !== null && candidate.publishedYear !== book.publishedYear) {
    const nextYear = candidate.publishedYear;
    fields.push({
      key: 'publishedYear',
      label: 'Ano de publicação',
      description:
        book.publishedYear !== null
          ? `${book.publishedYear} → ${nextYear}`
          : `Preencher: ${nextYear}`,
      defaultChecked: book.publishedYear === null,
      applyToPatch: (patch) => {
        patch.publishedYear = nextYear;
      },
    });
  }

  const currentLanguage = book.language?.trim() || null;
  const nextLanguage = candidate.language?.trim() || null;
  if (nextLanguage && nextLanguage !== currentLanguage) {
    fields.push({
      key: 'language',
      label: 'Idioma',
      description: currentLanguage
        ? `${currentLanguage} → ${nextLanguage}`
        : `Preencher: ${nextLanguage}`,
      defaultChecked: !currentLanguage,
      applyToPatch: (patch) => {
        patch.language = nextLanguage;
      },
    });
  }

  if (!options.keepCurrentIsbn) {
    const currentIsbnRaw = book.isbn?.trim() || null;
    const nextIsbnRaw = candidate.isbn?.trim() || null;
    const currentIsbnNorm = normalizeIsbn(currentIsbnRaw) ?? currentIsbnRaw;
    const nextIsbnNorm = normalizeIsbn(nextIsbnRaw) ?? nextIsbnRaw;
    if (nextIsbnRaw && nextIsbnNorm !== currentIsbnNorm) {
      fields.push({
        key: 'isbn',
        label: 'ISBN',
        description: currentIsbnRaw
          ? `${currentIsbnRaw} → ${nextIsbnRaw}`
          : `Preencher: ${nextIsbnRaw}`,
        defaultChecked: !currentIsbnRaw,
        applyToPatch: (patch) => {
          patch.isbn = nextIsbnRaw;
        },
      });
    }
  }

  return fields;
}

export function EnrichBookModal({ book, busy, onClose, onApply }: EnrichBookModalProps) {
  const { isOnline } = useSync();
  const initialQuery = `${book.title} ${book.authors[0] ?? ''}`.trim();

  const [step, setStep] = useState<ModalStep>('search');
  const [query, setQuery] = useState(initialQuery);
  const [lang, setLang] = useState<SearchLangFilter>('pt');
  const [searching, setSearching] = useState(isOnline);
  const [results, setResults] = useState<ExternalWorkSearchResult[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [isbnContext, setIsbnContext] = useState<IsbnContextState | null>(null);
  const [editionsSession, setEditionsSession] = useState<EditionsSessionState | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<ExternalBookMetadata | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<EditionFieldKey>>(() => new Set());

  const {
    selectingKey: selectingCandidateKey,
    selectCandidate: selectExternalCandidate,
    cancelSelection: cancelCandidateSelection,
  } = useExternalCandidateSelection();

  const requestIdRef = useRef(0);
  const editionsRequestIdRef = useRef(0);

  const runSearch = useCallback(
    async (term: string, nextLang: SearchLangFilter) => {
      const trimmed = term.trim();
      if (!trimmed) {
        setErrorMessage('Informe um título ou Autor para buscar correspondências.');
        return;
      }

      const requestId = ++requestIdRef.current;
      editionsRequestIdRef.current += 1;
      cancelCandidateSelection();
      setStep('search');
      setSearching(true);
      setErrorMessage(null);
      setWarningMessage(null);
      setSelectedCandidate(null);

      const response = await searchExternalBooks(trimmed, nextLang);
      if (requestId !== requestIdRef.current) return;

      setSearching(false);
      if (!response.ok) {
        setResults([]);
        setErrorMessage(response.message);
        return;
      }

      setResults(response.data.results);
      setWarningMessage(response.data.warning ?? null);
    },
    [cancelCandidateSelection],
  );

  const loadWorkEditions = useCallback(
    (
      work: ExternalWork,
      targetLang: SearchLangFilter,
      fallbackEdition: ExternalEdition,
      fallbackProvidersUsed: MetadataProvider[],
    ) => {
      const reqId = ++editionsRequestIdRef.current;
      void fetchWorkEditions(work.provider, work.workId, targetLang).then((response) => {
        if (reqId !== editionsRequestIdRef.current) return;
        if (!response.ok) {
          setEditionsSession((prev) =>
            prev && prev.work.workId === work.workId
              ? {
                  ...prev,
                  editions: [fallbackEdition],
                  selectedEditionId: fallbackEdition.editionId,
                  loading: false,
                  notice: response.message,
                  degraded: true,
                }
              : prev,
          );
          return;
        }
        const loaded =
          response.data.editions.length > 0 ? response.data.editions : [fallbackEdition];
        setEditionsSession((prev) => {
          if (!prev || prev.work.workId !== work.workId) return prev;
          const keepSelected = loaded.some((ed) => ed.editionId === prev.selectedEditionId);
          return {
            ...prev,
            work: response.data.work,
            providersUsed: response.data.providersUsed.length
              ? response.data.providersUsed
              : fallbackProvidersUsed,
            editions: loaded,
            lang: response.data.effectiveLang,
            selectedEditionId: keepSelected
              ? prev.selectedEditionId
              : (loaded[0]?.editionId ?? ''),
            loading: false,
            notice: response.data.warning ?? null,
            degraded: false,
          };
        });
      });
    },
    [],
  );

  useEffect(() => {
    let active = true;
    if (!isOnline) {
      setSearching(false);
      setStep('search');
      setErrorMessage('Escolher edição nas bases externas precisa de conexão com a internet.');
      return;
    }

    async function initialLookup() {
      const normalizedIsbn = normalizeIsbn(book.isbn);
      if (normalizedIsbn) {
        const requestId = ++requestIdRef.current;
        setSearching(true);
        setErrorMessage(null);
        setWarningMessage(null);
        const isbnRes = await lookupExternalBookByIsbn(normalizedIsbn, 'pt');
        if (!active || requestId !== requestIdRef.current) return;
        if (isbnRes.ok && isbnRes.data.work && isbnRes.data.editions.length > 0) {
          const matchedEdition =
            isbnRes.data.editions.find((ed) => ed.editionId === isbnRes.data.matchedEditionId) ??
            isbnRes.data.editions[0]!;
          setIsbnContext({
            isbn: normalizedIsbn,
            keepCurrentIsbn: true,
            viaShortcut: false,
          });
          setEditionsSession({
            work: isbnRes.data.work,
            providersUsed: isbnRes.data.providersUsed,
            editions: isbnRes.data.editions,
            fallbackEdition: matchedEdition,
            lang: isbnRes.data.effectiveLang,
            selectedEditionId: matchedEdition.editionId,
            loading: false,
            notice: isbnRes.data.warning ?? null,
            degraded: false,
            cameFromSearch: false,
          });
          setSearching(false);
          setStep('editions');
          return;
        }
      }
      if (active) {
        await runSearch(initialQuery, 'pt');
      }
    }

    void initialLookup();
    return () => {
      active = false;
    };
  }, [book.isbn, initialQuery, isOnline, runSearch]);

  const keepCurrentIsbn = Boolean(isbnContext?.keepCurrentIsbn);

  const fieldOptions = useMemo(
    () =>
      selectedCandidate
        ? buildEditionFieldOptions(book, selectedCandidate, { keepCurrentIsbn })
        : [],
    [book, keepCurrentIsbn, selectedCandidate],
  );

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runSearch(query, lang);
  }

  function handleChangeLang(nextLang: SearchLangFilter) {
    if (nextLang === lang) return;
    setLang(nextLang);
    void runSearch(query, nextLang);
  }

  function handlePickWork(entry: ExternalWorkSearchResult) {
    cancelCandidateSelection();
    setErrorMessage(null);
    setWarningMessage(null);

    const requiresOnDemandFetch = entry.work.provider === 'hardcover';
    setEditionsSession({
      work: entry.work,
      providersUsed: entry.providersUsed,
      editions: [entry.recommendedEdition],
      fallbackEdition: entry.recommendedEdition,
      lang,
      selectedEditionId: entry.recommendedEdition.editionId,
      loading: requiresOnDemandFetch,
      notice: null,
      degraded: false,
      cameFromSearch: true,
    });
    setStep('editions');

    if (requiresOnDemandFetch) {
      loadWorkEditions(entry.work, lang, entry.recommendedEdition, entry.providersUsed);
    }
  }

  function handleRetryWorkEditions() {
    if (!editionsSession) return;
    setEditionsSession((prev) =>
      prev ? { ...prev, loading: true, notice: null, degraded: false } : prev,
    );
    loadWorkEditions(
      editionsSession.work,
      editionsSession.lang,
      editionsSession.fallbackEdition,
      editionsSession.providersUsed,
    );
  }

  function handleSearchWorkByTitleAndAuthor() {
    if (!editionsSession) return;
    const searchTerm =
      [editionsSession.work.title, editionsSession.work.authors[0] ?? '']
        .filter(Boolean)
        .join(' ')
        .trim() || initialQuery;
    editionsRequestIdRef.current += 1;
    cancelCandidateSelection();
    setIsbnContext((prev) => (prev ? { ...prev, viaShortcut: true } : prev));
    setEditionsSession(null);
    setQuery(searchTerm);
    void runSearch(searchTerm, lang);
  }

  function handleBackToSearchResults() {
    editionsRequestIdRef.current += 1;
    cancelCandidateSelection();
    setStep('search');
  }

  function handleConfirmEdition(edition: ExternalEdition) {
    if (!editionsSession) return;
    const candidate = workAndEditionToExternalBook(
      editionsSession.work,
      edition,
      editionsSession.providersUsed,
    );
    void selectExternalCandidate(candidate, (resolvedCandidate) => {
      const options = buildEditionFieldOptions(book, resolvedCandidate, {
        keepCurrentIsbn: Boolean(isbnContext?.keepCurrentIsbn),
      });
      setSelectedCandidate(resolvedCandidate);
      setCheckedKeys(new Set(options.filter((opt) => opt.defaultChecked).map((opt) => opt.key)));
      setStep('fields');
    });
  }

  function handleBackToEditions() {
    setStep('editions');
  }

  function toggleOption(key: EditionFieldKey) {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  async function handleConfirmApply() {
    if (!selectedCandidate) return;
    const patch: UpdateBookInput = {};
    for (const option of fieldOptions) {
      if (checkedKeys.has(option.key)) {
        option.applyToPatch(patch);
      }
    }

    const applied = await onApply(patch);
    if (applied) {
      onClose();
    }
  }

  const hasAnySelectedField = fieldOptions.some((opt) => checkedKeys.has(opt.key));

  const subtitle =
    step === 'fields'
      ? 'Escolha quais dados externos aplicar a este Livro.'
      : step === 'editions'
        ? 'Escolha a Edição que melhor corresponde ao seu Livro.'
        : `Buscando correspondências para "${book.title}".`;

  const selectedEditionIsbnNorm = selectedCandidate
    ? (normalizeIsbn(selectedCandidate.isbn) ?? selectedCandidate.isbn?.trim() ?? null)
    : null;
  const bookIsbnNorm = normalizeIsbn(book.isbn) ?? book.isbn?.trim() ?? null;
  const showKeptIsbnNote =
    keepCurrentIsbn &&
    Boolean(isbnContext?.isbn) &&
    Boolean(selectedEditionIsbnNorm) &&
    selectedEditionIsbnNorm !== bookIsbnNorm;

  return (
    <Dialog
      titleId="enrich-book-modal-title"
      busy={busy}
      sheetOnMobile
      onClose={onClose}
      dialogClassName="soft-card w-full sm:max-w-[680px] max-h-[90vh] rounded-t-[26px] sm:rounded-[24px] flex flex-col overflow-hidden"
    >
      {/* Cabeçalho */}
      <div className="px-5 pt-5 pb-4 border-b border-[var(--border)] space-y-3 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="enrich-book-modal-title"
              className="font-display text-[19px] font-bold text-[var(--ink)]"
            >
              Escolher edição
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5 truncate">{subtitle}</p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            disabled={busy}
            onClick={onClose}
            className="w-11 h-11 md:w-8 md:h-8 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer shrink-0"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {step === 'search' && (
          <div className="space-y-2.5">
            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={2}
                />
                <input
                  type="search"
                  aria-label="Buscar correspondência externa"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Título ou Autor..."
                  className="soft-input !pl-10 !py-0 h-11 md:h-9 text-[14px]"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="soft-btn-primary h-11 md:h-9 px-4 text-[13px] shrink-0 cursor-pointer"
              >
                {searching ? 'Buscando...' : 'Buscar'}
              </button>
            </form>

            <SearchLanguageToggle
              value={lang}
              onChange={handleChangeLang}
              ariaLabel="Idioma da busca de edições"
              compact
            />
          </div>
        )}
      </div>

      {/* Corpo rolável */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {step === 'search' ? (
          <>
            {errorMessage && <StatusBanner tone="error" message={errorMessage} />}
            {warningMessage && <StatusBanner tone="info" message={warningMessage} />}

            {searching ? (
              <div aria-busy="true" className="space-y-3">
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-[var(--border)] p-3.5 flex gap-3.5 animate-pulse"
                  >
                    <div className="w-12 aspect-[2/3] rounded-lg bg-[var(--soft)] shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-2/3 rounded bg-[var(--soft)]" />
                      <div className="h-3.5 w-1/3 rounded bg-[var(--soft)]/70" />
                    </div>
                  </div>
                ))}
              </div>
            ) : results.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-[14px] text-[var(--muted)]">
                  Nenhuma correspondência encontrada para &ldquo;{query.trim()}&rdquo;.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {lang === 'pt' && (
                    <button
                      type="button"
                      onClick={() => handleChangeLang('all')}
                      className="min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
                    >
                      Tentar em Todos os idiomas
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void runSearch(query, lang)}
                    className="min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                  >
                    Tentar novamente
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
              <ul aria-label="Correspondências externas" className="space-y-3">
                {results.map((entry) => {
                  const key = `${entry.work.provider}:${entry.work.workId}`;
                  return (
                    <li key={key}>
                      <ExternalWorkResultCard
                        work={entry.work}
                        recommendedEdition={entry.recommendedEdition}
                        actions={
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePickWork(entry)}
                            className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 text-[13px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.4} />
                            <span>Escolher</span>
                          </button>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : step === 'editions' && editionsSession ? (
          <div className="space-y-3">
            {editionsSession.cameFromSearch && results.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleBackToSearchResults}
                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
              >
                <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Voltar aos resultados</span>
              </button>
            )}

            <EditionSelector
              work={editionsSession.work}
              editions={editionsSession.editions}
              lang={editionsSession.lang}
              onChangeLang={(nextLang) =>
                setEditionsSession((prev) => (prev ? { ...prev, lang: nextLang } : prev))
              }
              selectedEditionId={editionsSession.selectedEditionId}
              onSelectedEditionIdChange={(editionId) =>
                setEditionsSession((prev) =>
                  prev ? { ...prev, selectedEditionId: editionId } : prev,
                )
              }
              onConfirm={handleConfirmEdition}
              loading={editionsSession.loading}
              busy={selectingCandidateKey !== null || busy}
              showHeading={false}
              matchIsbn={isbnContext?.isbn ?? null}
              effectiveIsbnOverride={isbnContext?.keepCurrentIsbn ? isbnContext.isbn : null}
              noticeBanner={
                editionsSession.notice ? (
                  <StatusBanner
                    tone="info"
                    message={editionsSession.notice}
                    action={
                      editionsSession.degraded ? (
                        <button
                          type="button"
                          onClick={handleRetryWorkEditions}
                          className="min-h-[44px] md:min-h-0 px-3.5 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                        >
                          Tentar novamente
                        </button>
                      ) : undefined
                    }
                  />
                ) : undefined
              }
              inlineControls={
                isbnContext ? (
                  <label className="flex items-start gap-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isbnContext.keepCurrentIsbn}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIsbnContext((prev) =>
                          prev ? { ...prev, keepCurrentIsbn: checked } : prev,
                        );
                      }}
                      className="mt-0.5 h-4 w-4 accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-[13px] font-semibold text-[var(--ink)] tabular-nums">
                        Manter o ISBN atual ({isbnContext.isbn})
                      </span>
                      <span className="block text-[12px] text-[var(--muted)]">
                        Preserva o ISBN atual mesmo se você escolher outra Edição. Desmarque para
                        permitir alterá-lo na próxima etapa.
                      </span>
                    </span>
                  </label>
                ) : undefined
              }
              footer={
                isbnContext
                  ? (() => {
                      const emphasize = shouldEmphasizeTitleAuthorShortcut(
                        editionsSession.work,
                        editionsSession.editions,
                      );
                      return (
                        <div
                          className={[
                            'rounded-[20px] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                            emphasize
                              ? 'bg-[var(--star-bg)] border border-[var(--star)]/30'
                              : 'bg-[var(--surface)] border border-[var(--border)]',
                          ].join(' ')}
                        >
                          <p className="text-[13px] text-[var(--ink-2)]">
                            {emphasize
                              ? 'Poucos dados encontrados para este ISBN? Você pode buscar a Obra principal por título e Autor.'
                              : 'Não é a Obra que você procura?'}
                          </p>
                          <button
                            type="button"
                            onClick={handleSearchWorkByTitleAndAuthor}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors shrink-0 cursor-pointer"
                          >
                            <Search aria-hidden="true" className="w-3.5 h-3.5" />
                            <span>Buscar esta Obra por título e Autor</span>
                          </button>
                        </div>
                      );
                    })()
                  : undefined
              }
            />
          </div>
        ) : selectedCandidate ? (
          <div className="space-y-4">
            <button
              type="button"
              disabled={busy}
              onClick={handleBackToEditions}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
            >
              <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Voltar para Edições</span>
            </button>

            <div className="flex items-start gap-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3.5">
              <div className="w-[54px] shrink-0">
                <BookCover
                  title={selectedCandidate.title}
                  authors={selectedCandidate.authors}
                  coverUrl={selectedCandidate.coverUrl}
                  coverSource={selectedCandidate.coverUrl ? 'external' : 'typographic'}
                  compact
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-display text-[15px] font-bold text-[var(--ink)]">
                  {selectedCandidate.title}
                </div>
                <div className="text-[12px] text-[var(--muted)]">
                  {selectedCandidate.authors.join(', ')}
                </div>
                {selectedCandidate.externalRating !== null && (
                  <ExternalRatingBadge
                    rating={selectedCandidate.externalRating}
                    count={selectedCandidate.externalRatingsCount}
                    source={selectedCandidate.externalRatingSource}
                    showSource
                    prefix="Média externa"
                  />
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[12px] font-semibold text-[var(--ink-2)]">
                Selecione os campos para aplicar:
              </p>

              {fieldOptions.map((option) => (
                <label
                  key={option.key}
                  className="flex items-start gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checkedKeys.has(option.key)}
                    disabled={busy}
                    onChange={() => toggleOption(option.key)}
                    className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                  />
                  <div className="text-[13px] min-w-0">
                    <div className="font-semibold text-[var(--ink)]">{option.label}</div>
                    <p className="text-[12px] text-[var(--muted)] line-clamp-2 mt-0.5">
                      {option.description}
                    </p>
                  </div>
                </label>
              ))}

              {showKeptIsbnNote && isbnContext && (
                <p className="text-[12px] text-[var(--muted)] bg-[var(--bg)] border border-[var(--border)] rounded-xl px-3.5 py-2 leading-relaxed tabular-nums">
                  ISBN atual mantido ({isbnContext.isbn}) — &ldquo;Manter o ISBN atual&rdquo; está
                  marcado.
                </p>
              )}

              {fieldOptions.length === 0 && (
                <p className="text-[13px] text-[var(--muted)] bg-[var(--bg)] rounded-xl px-3.5 py-3">
                  Todos os campos desta Edição já coincidem com o Livro atual.
                </p>
              )}
            </div>

            <p className="text-[12px] text-[var(--muted)] bg-[var(--bg)] rounded-xl px-3.5 py-2.5 leading-relaxed">
              Seus dados pessoais (Situação de posse, Estado de leitura, Progresso de leitura,
              Avaliação, Favorito, Prateleiras, Anotações, datas, vínculo de Série) e o Formato
              serão preservados.
            </p>
          </div>
        ) : null}
      </div>

      {/* Rodapé */}
      <div className="px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-end gap-2.5 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        {step === 'fields' && selectedCandidate && (
          <button
            type="button"
            disabled={busy || !hasAnySelectedField}
            onClick={() => void handleConfirmApply()}
            className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer disabled:opacity-50"
          >
            <Check aria-hidden="true" className="w-4 h-4" strokeWidth={2.5} />
            <span>{busy ? 'Aplicando...' : 'Aplicar dados'}</span>
          </button>
        )}
      </div>
    </Dialog>
  );
}
