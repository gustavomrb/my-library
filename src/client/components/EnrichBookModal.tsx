import { ArrowLeft, Check, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { deduplicateStrings, type Book, type UpdateBookInput } from '@shared/books';
import {
  formatExternalRating,
  formatMetadataProviderLabel,
  normalizeIsbn,
  workAndEditionToExternalBook,
  type ExternalBookMetadata,
  type SearchLangFilter,
} from '@shared/metadata';
import { useSync } from '../context/SyncContext';
import { lookupExternalBookByIsbn, searchExternalBooks } from '../lib/books-api';
import {
  getExternalCandidateKey,
  useExternalCandidateSelection,
} from '../lib/use-external-candidate-selection';
import { BookCover } from './BookCover';
import {
  ExternalBookResultCard,
  ExternalRatingBadge,
  SearchLanguageToggle,
} from './ExternalBookResultCard';
import { Dialog } from './Dialog';
import { StatusBanner } from './StatusBanner';

interface EnrichBookModalProps {
  book: Book;
  busy: boolean;
  onClose: () => void;
  onApply: (patch: UpdateBookInput) => Promise<boolean>;
}

type EnrichmentFieldKey =
  | 'cover'
  | 'synopsis'
  | 'totalPages'
  | 'genres'
  | 'externalRating'
  | 'technicalDetails';

interface EnrichmentOptionDescriptor {
  key: EnrichmentFieldKey;
  label: string;
  description: string;
  defaultChecked: boolean;
  applyToPatch: (patch: UpdateBookInput) => void;
}

function buildEnrichmentOptions(
  book: Book,
  candidate: ExternalBookMetadata,
): EnrichmentOptionDescriptor[] {
  const options: EnrichmentOptionDescriptor[] = [];

  if (candidate.coverUrl) {
    const coverUrl = candidate.coverUrl;
    options.push({
      key: 'cover',
      label: 'Capa',
      description:
        book.coverUrl && book.coverSource !== 'typographic'
          ? 'Substituir capa atual pela capa encontrada nas bases'
          : 'Preencher capa encontrada nas bases',
      defaultChecked: !book.coverUrl || book.coverSource === 'typographic',
      applyToPatch: (patch) => {
        patch.coverUrl = coverUrl;
        patch.coverSource = 'external';
      },
    });
  }

  if (candidate.synopsis) {
    const synopsis = candidate.synopsis;
    options.push({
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
    options.push({
      key: 'totalPages',
      label: `Total de páginas (${totalPages})`,
      description:
        book.totalPages !== null
          ? `Atual: ${book.totalPages} páginas`
          : 'Preencher total de páginas do Livro',
      defaultChecked: book.totalPages === null,
      applyToPatch: (patch) => {
        patch.totalPages = totalPages;
      },
    });
  }

  if (candidate.genres.length > 0) {
    options.push({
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
    options.push({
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

  const missingTech: Partial<
    Pick<UpdateBookInput, 'isbn' | 'publisher' | 'publishedYear' | 'language'>
  > = {};
  if (!book.isbn && candidate.isbn) missingTech.isbn = candidate.isbn;
  if (!book.publisher && candidate.publisher) missingTech.publisher = candidate.publisher;
  if (book.publishedYear === null && candidate.publishedYear !== null) {
    missingTech.publishedYear = candidate.publishedYear;
  }
  if (!book.language && candidate.language) missingTech.language = candidate.language;

  const techSummary = [
    missingTech.isbn ? `ISBN ${missingTech.isbn}` : null,
    missingTech.publisher ? `Editora ${missingTech.publisher}` : null,
    missingTech.publishedYear ? `Ano ${missingTech.publishedYear}` : null,
    missingTech.language ? `Idioma ${missingTech.language}` : null,
  ].filter(Boolean);

  if (techSummary.length > 0) {
    options.push({
      key: 'technicalDetails',
      label: 'Campos vazios da ficha técnica',
      description: techSummary.join(' · '),
      defaultChecked: true,
      applyToPatch: (patch) => {
        if (missingTech.isbn) patch.isbn = missingTech.isbn;
        if (missingTech.publisher) patch.publisher = missingTech.publisher;
        if (missingTech.publishedYear !== undefined) patch.publishedYear = missingTech.publishedYear;
        if (missingTech.language) patch.language = missingTech.language;
      },
    });
  }

  return options;
}

export function EnrichBookModal({ book, busy, onClose, onApply }: EnrichBookModalProps) {
  const { isOnline } = useSync();
  const initialQuery = `${book.title} ${book.authors[0] ?? ''}`.trim();

  const [query, setQuery] = useState(initialQuery);
  const [lang, setLang] = useState<SearchLangFilter>('pt');
  const [searching, setSearching] = useState(isOnline);
  const [results, setResults] = useState<ExternalBookMetadata[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<ExternalBookMetadata | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<EnrichmentFieldKey>>(() => new Set());
  const {
    selectingKey: selectingCandidateKey,
    selectCandidate: selectExternalCandidate,
    cancelSelection: cancelCandidateSelection,
  } = useExternalCandidateSelection();

  const requestIdRef = useRef(0);

  const runSearch = useCallback(async (term: string, nextLang: SearchLangFilter) => {
    const trimmed = term.trim();
    if (!trimmed) {
      setErrorMessage('Informe um termo ou ISBN para buscar correspondências.');
      return;
    }

    const requestId = ++requestIdRef.current;
    cancelCandidateSelection();
    setSearching(true);
    setErrorMessage(null);
    setWarningMessage(null);
    setSelected(null);

    const response = await searchExternalBooks(trimmed, nextLang);
    if (requestId !== requestIdRef.current) return;

    setSearching(false);
    if (!response.ok) {
      setResults([]);
      setErrorMessage(response.message);
      return;
    }

    setResults(
      response.data.results.map((entry) =>
        workAndEditionToExternalBook(
          entry.work,
          entry.recommendedEdition,
          entry.providersUsed,
        ),
      ),
    );
    setWarningMessage(response.data.warning ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    if (!isOnline) {
      setSearching(false);
      setErrorMessage(
        'Enriquecer metadados nas bases externas precisa de conexão com a internet.',
      );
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
          setResults([
            workAndEditionToExternalBook(
              isbnRes.data.work,
              matchedEdition,
              isbnRes.data.providersUsed,
            ),
          ]);
          setWarningMessage(isbnRes.data.warning ?? null);
          setSearching(false);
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

  const enrichmentOptions = useMemo(
    () => (selected ? buildEnrichmentOptions(book, selected) : []),
    [book, selected],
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

  function handlePickCandidate(candidate: ExternalBookMetadata) {
    void selectExternalCandidate(candidate, (resolvedCandidate) => {
      const options = buildEnrichmentOptions(book, resolvedCandidate);
      setSelected(resolvedCandidate);
      setCheckedKeys(
        new Set(options.filter((opt) => opt.defaultChecked).map((opt) => opt.key)),
      );
    });
  }

  function toggleOption(key: EnrichmentFieldKey) {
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
    if (!selected) return;
    const patch: UpdateBookInput = {};
    for (const option of enrichmentOptions) {
      if (checkedKeys.has(option.key)) {
        option.applyToPatch(patch);
      }
    }

    const applied = await onApply(patch);
    if (applied) {
      onClose();
    }
  }

  const hasAnySelectedField = enrichmentOptions.some((opt) => checkedKeys.has(opt.key));

  return (
    <Dialog
      titleId="enrich-book-modal-title"
      busy={busy}
      sheetOnMobile
      onClose={onClose}
      dialogClassName="soft-card w-full sm:max-w-[600px] max-h-[90vh] rounded-t-[26px] sm:rounded-[24px] flex flex-col overflow-hidden"
    >
      {/* Cabeçalho */}
      <div className="px-5 pt-5 pb-4 border-b border-[var(--border)] space-y-3 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="enrich-book-modal-title"
              className="font-display text-[19px] font-bold text-[var(--ink)]"
            >
              Buscar dados nas bases
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5 truncate">
              {selected
                ? 'Escolha quais dados externos aplicar a este Livro.'
                : `Buscando correspondências para "${book.title}".`}
            </p>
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

        {!selected && (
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
                  placeholder="Título, Autor ou ISBN..."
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
              ariaLabel="Idioma da busca de enriquecimento"
              compact
            />
          </div>
        )}
      </div>

      {/* Corpo rolável */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {!selected ? (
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
              <div className="py-8 text-center space-y-2">
                <p className="text-[14px] text-[var(--muted)]">
                  Nenhuma correspondência encontrada para &ldquo;{query.trim()}&rdquo;.
                </p>
                {lang === 'pt' && (
                  <button
                    type="button"
                    onClick={() => handleChangeLang('all')}
                    className="inline-flex items-center min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
                  >
                    Tentar em Todos os idiomas
                  </button>
                )}
              </div>
            ) : (
              <ul aria-label="Correspondências externas" className="space-y-3">
                {results.map((candidate) => {
                  const candidateKey = getExternalCandidateKey(candidate);
                  const isSelectingThis = selectingCandidateKey === candidateKey;
                  return (
                    <li key={candidateKey}>
                      <ExternalBookResultCard
                        candidate={candidate}
                        actions={
                          <button
                            type="button"
                            disabled={selectingCandidateKey !== null || busy}
                            onClick={() => void handlePickCandidate(candidate)}
                            className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 text-[13px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.4} />
                            <span>{isSelectingThis ? 'Carregando...' : 'Selecionar'}</span>
                          </button>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
            >
              <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Voltar aos resultados</span>
            </button>

            <div className="flex items-start gap-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3.5">
              <div className="w-[54px] shrink-0">
                <BookCover
                  title={selected.title}
                  authors={selected.authors}
                  coverUrl={selected.coverUrl}
                  coverSource={selected.coverUrl ? 'external' : 'typographic'}
                  compact
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-display text-[15px] font-bold text-[var(--ink)]">
                  {selected.title}
                </div>
                <div className="text-[12px] text-[var(--muted)]">
                  {selected.authors.join(', ')}
                </div>
                {selected.externalRating !== null && (
                  <ExternalRatingBadge
                    rating={selected.externalRating}
                    count={selected.externalRatingsCount}
                    source={selected.externalRatingSource}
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

              {enrichmentOptions.map((option) => (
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
            </div>

            <p className="text-[12px] text-[var(--muted)] bg-[var(--bg)] rounded-xl px-3.5 py-2.5 leading-relaxed">
              Seus dados pessoais (Situação de posse, Estado de leitura, Progresso de leitura,
              Avaliação, Favorito, Prateleiras e Anotações) serão preservados.
            </p>
          </div>
        )}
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
        {selected && (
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
