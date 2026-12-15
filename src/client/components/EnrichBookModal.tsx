import { ArrowLeft, Check, Search, Star, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Book, UpdateBookInput } from '@shared/books';
import {
  formatExternalRating,
  normalizeIsbn,
  type ExternalBookMetadata,
  type SearchLangFilter,
} from '@shared/metadata';
import { lookupExternalBookByIsbn, searchExternalBooks } from '../lib/books-api';
import { BookCover } from './BookCover';
import { ExternalBookResultCard } from './ExternalBookResultCard';
import { StatusBanner } from './StatusBanner';

interface EnrichBookModalProps {
  book: Book;
  busy: boolean;
  onClose: () => void;
  onApply: (patch: UpdateBookInput) => Promise<boolean>;
}

interface EnrichmentSelection {
  cover: boolean;
  synopsis: boolean;
  totalPages: boolean;
  genres: boolean;
  externalRating: boolean;
  technicalDetails: boolean;
}

function mergeGenresPreservingExisting(existing: string[], incoming: string[]): string[] {
  const seen = new Set(existing.map((genre) => genre.toLocaleLowerCase('pt-BR')));
  const merged = [...existing];
  for (const genre of incoming) {
    const key = genre.toLocaleLowerCase('pt-BR');
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(genre);
    }
  }
  return merged;
}

function getMissingTechnicalDetails(book: Book, candidate: ExternalBookMetadata) {
  const details: Partial<
    Pick<UpdateBookInput, 'isbn' | 'publisher' | 'publishedYear' | 'language'>
  > = {};
  if (!book.isbn && candidate.isbn) details.isbn = candidate.isbn;
  if (!book.publisher && candidate.publisher) details.publisher = candidate.publisher;
  if (book.publishedYear === null && candidate.publishedYear !== null) {
    details.publishedYear = candidate.publishedYear;
  }
  if (!book.language && candidate.language) details.language = candidate.language;
  return details;
}

export function EnrichBookModal({ book, busy, onClose, onApply }: EnrichBookModalProps) {
  const initialQuery = `${book.title} ${book.authors[0] ?? ''}`.trim();

  const [query, setQuery] = useState(initialQuery);
  const [lang, setLang] = useState<SearchLangFilter>('pt');
  const [searching, setSearching] = useState(true);
  const [results, setResults] = useState<ExternalBookMetadata[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<ExternalBookMetadata | null>(null);
  const [selection, setSelection] = useState<EnrichmentSelection>({
    cover: false,
    synopsis: false,
    totalPages: false,
    genres: false,
    externalRating: false,
    technicalDetails: false,
  });

  const requestIdRef = useRef(0);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose]);

  const runSearch = useCallback(async (term: string, nextLang: SearchLangFilter) => {
    const trimmed = term.trim();
    if (!trimmed) {
      setErrorMessage('Informe um termo ou ISBN para buscar correspondências.');
      return;
    }

    const requestId = ++requestIdRef.current;
    setSearching(true);
    setErrorMessage(null);
    setSelected(null);

    const response = await searchExternalBooks(trimmed, nextLang);
    if (requestId !== requestIdRef.current) return;

    setSearching(false);
    if (!response.ok) {
      setResults([]);
      setErrorMessage(response.message);
      return;
    }

    setResults(response.data.results);
  }, []);

  useEffect(() => {
    let active = true;
    async function initialLookup() {
      const requestId = ++requestIdRef.current;
      setSearching(true);
      setErrorMessage(null);

      const normalizedIsbn = normalizeIsbn(book.isbn);
      if (normalizedIsbn) {
        const isbnRes = await lookupExternalBookByIsbn(normalizedIsbn);
        if (!active || requestId !== requestIdRef.current) return;
        if (isbnRes.ok && isbnRes.data.result) {
          setResults([isbnRes.data.result]);
          setSearching(false);
          return;
        }
      }

      const textRes = await searchExternalBooks(initialQuery, 'pt');
      if (!active || requestId !== requestIdRef.current) return;
      setSearching(false);
      if (!textRes.ok) {
        setResults([]);
        setErrorMessage(textRes.message);
        return;
      }
      setResults(textRes.data.results);
    }

    void initialLookup();
    return () => {
      active = false;
    };
  }, [book.isbn, initialQuery]);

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
    const missingTech = getMissingTechnicalDetails(book, candidate);
    setSelected(candidate);
    setSelection({
      cover: Boolean(candidate.coverUrl) && (!book.coverUrl || book.coverSource === 'typographic'),
      synopsis: Boolean(candidate.synopsis) && !book.synopsis,
      totalPages: candidate.totalPages !== null && book.totalPages === null,
      genres: candidate.genres.length > 0,
      externalRating: candidate.externalRating !== null,
      technicalDetails: Object.keys(missingTech).length > 0,
    });
  }

  async function handleConfirmApply() {
    if (!selected) return;
    const patch: UpdateBookInput = {};

    if (selection.cover && selected.coverUrl) {
      patch.coverUrl = selected.coverUrl;
      patch.coverSource = 'external';
    }
    if (selection.synopsis && selected.synopsis) {
      patch.synopsis = selected.synopsis;
    }
    if (selection.totalPages && selected.totalPages !== null) {
      patch.totalPages = selected.totalPages;
    }
    if (selection.genres && selected.genres.length > 0) {
      patch.genres = mergeGenresPreservingExisting(book.genres, selected.genres);
    }
    if (selection.externalRating && selected.externalRating !== null) {
      patch.externalRating = selected.externalRating;
      patch.externalRatingsCount = selected.externalRatingsCount;
    }
    if (selection.technicalDetails) {
      const missingTech = getMissingTechnicalDetails(book, selected);
      if (missingTech.isbn) patch.isbn = missingTech.isbn;
      if (missingTech.publisher) patch.publisher = missingTech.publisher;
      if (missingTech.publishedYear !== undefined) patch.publishedYear = missingTech.publishedYear;
      if (missingTech.language) patch.language = missingTech.language;
    }

    const applied = await onApply(patch);
    if (applied) {
      onClose();
    }
  }

  const missingTechDetails = selected ? getMissingTechnicalDetails(book, selected) : {};
  const missingTechSummary = [
    missingTechDetails.isbn ? `ISBN ${missingTechDetails.isbn}` : null,
    missingTechDetails.publisher ? `Editora ${missingTechDetails.publisher}` : null,
    missingTechDetails.publishedYear ? `Ano ${missingTechDetails.publishedYear}` : null,
    missingTechDetails.language ? `Idioma ${missingTechDetails.language}` : null,
  ].filter(Boolean);

  const hasAnySelectedField =
    selected !== null &&
    ((selection.cover && Boolean(selected.coverUrl)) ||
      (selection.synopsis && Boolean(selected.synopsis)) ||
      (selection.totalPages && selected.totalPages !== null) ||
      (selection.genres && selected.genres.length > 0) ||
      (selection.externalRating && selected.externalRating !== null) ||
      (selection.technicalDetails && missingTechSummary.length > 0));

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-[2px] sm:p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="enrich-book-modal-title"
        className="soft-card w-full sm:max-w-[600px] max-h-[90vh] rounded-t-[26px] sm:rounded-[24px] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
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
              className="w-8 h-8 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!selected && (
            <div className="space-y-2.5">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={2}
                  />
                  <input
                    type="search"
                    aria-label="Buscar correspondência externa"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Título, Autor ou ISBN..."
                    className="soft-input !pl-10 !py-2 text-[14px]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="soft-btn-primary px-4 py-2 text-[13.5px] shrink-0 cursor-pointer"
                >
                  {searching ? 'Buscando...' : 'Buscar'}
                </button>
              </form>

              <div
                role="group"
                aria-label="Idioma da busca de enriquecimento"
                className="inline-flex items-center gap-1.5"
              >
                <button
                  type="button"
                  aria-pressed={lang === 'pt'}
                  onClick={() => handleChangeLang('pt')}
                  className={[
                    'px-3 py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer',
                    lang === 'pt'
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)]',
                  ].join(' ')}
                >
                  Português
                </button>
                <button
                  type="button"
                  aria-pressed={lang === 'all'}
                  onClick={() => handleChangeLang('all')}
                  className={[
                    'px-3 py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer',
                    lang === 'all'
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:bg-[var(--bg)]',
                  ].join(' ')}
                >
                  Todos os idiomas
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {!selected ? (
            <>
              {errorMessage && <StatusBanner tone="error" message={errorMessage} />}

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
                      className="text-[13px] font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
                    >
                      Tentar em Todos os idiomas
                    </button>
                  )}
                </div>
              ) : (
                <ul aria-label="Correspondências externas" className="space-y-3">
                  {results.map((candidate) => (
                    <li key={`${candidate.provider}:${candidate.externalId}`}>
                      <ExternalBookResultCard
                        candidate={candidate}
                        actions={
                          <button
                            type="button"
                            onClick={() => handlePickCandidate(candidate)}
                            className="soft-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
                            <span>Selecionar</span>
                          </button>
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                disabled={busy}
                onClick={() => setSelected(null)}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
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
                  <div className="text-[12.5px] text-[var(--muted)]">
                    {selected.authors.join(', ')}
                  </div>
                  {selected.externalRating !== null && (
                    <div className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--star)]">
                      <Star className="w-3 h-3" fill="var(--star)" stroke="var(--star)" />
                      <span>
                        Média externa: {formatExternalRating(selected.externalRating)}
                        {selected.externalRatingsCount
                          ? ` (${selected.externalRatingsCount.toLocaleString('pt-BR')})`
                          : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[12.5px] font-semibold text-[var(--ink-2)]">
                  Selecione os campos para aplicar:
                </p>

                {selected.coverUrl && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.cover}
                      disabled={busy}
                      onChange={(e) =>
                        setSelection((prev) => ({ ...prev, cover: e.target.checked }))
                      }
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <div className="text-[13px] min-w-0">
                      <div className="font-semibold text-[var(--ink)]">Capa</div>
                      <div className="text-[12px] text-[var(--muted)]">
                        {book.coverUrl && book.coverSource !== 'typographic'
                          ? 'Substituir capa atual pela capa encontrada nas bases'
                          : 'Preencher capa encontrada nas bases'}
                      </div>
                    </div>
                  </label>
                )}

                {selected.synopsis && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.synopsis}
                      disabled={busy}
                      onChange={(e) =>
                        setSelection((prev) => ({ ...prev, synopsis: e.target.checked }))
                      }
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <div className="text-[13px] min-w-0">
                      <div className="font-semibold text-[var(--ink)]">Sinopse</div>
                      <p className="text-[12px] text-[var(--muted)] line-clamp-2 mt-0.5">
                        {selected.synopsis}
                      </p>
                    </div>
                  </label>
                )}

                {selected.totalPages !== null && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.totalPages}
                      disabled={busy}
                      onChange={(e) =>
                        setSelection((prev) => ({ ...prev, totalPages: e.target.checked }))
                      }
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <div className="text-[13px] min-w-0">
                      <div className="font-semibold text-[var(--ink)]">
                        Total de páginas ({selected.totalPages})
                      </div>
                      <div className="text-[12px] text-[var(--muted)]">
                        {book.totalPages !== null
                          ? `Atual: ${book.totalPages} páginas`
                          : 'Preencher total de páginas do Livro'}
                      </div>
                    </div>
                  </label>
                )}

                {selected.genres.length > 0 && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.genres}
                      disabled={busy}
                      onChange={(e) =>
                        setSelection((prev) => ({ ...prev, genres: e.target.checked }))
                      }
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <div className="text-[13px] min-w-0">
                      <div className="font-semibold text-[var(--ink)]">
                        Gêneros ({selected.genres.join(', ')})
                      </div>
                      <div className="text-[12px] text-[var(--muted)]">
                        Mescla com seus Gêneros atuais sem remover Gêneros personalizados.
                      </div>
                    </div>
                  </label>
                )}

                {selected.externalRating !== null && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.externalRating}
                      disabled={busy}
                      onChange={(e) =>
                        setSelection((prev) => ({
                          ...prev,
                          externalRating: e.target.checked,
                        }))
                      }
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <div className="text-[13px] min-w-0">
                      <div className="font-semibold text-[var(--ink)]">
                        Média externa ({formatExternalRating(selected.externalRating)}
                        {selected.externalRatingsCount
                          ? ` · ${selected.externalRatingsCount.toLocaleString('pt-BR')} avaliações`
                          : ''}
                        )
                      </div>
                      <div className="text-[12px] text-[var(--muted)]">
                        Referência pública externa, separada da sua Avaliação pessoal.
                      </div>
                    </div>
                  </label>
                )}

                {missingTechSummary.length > 0 && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selection.technicalDetails}
                      disabled={busy}
                      onChange={(e) =>
                        setSelection((prev) => ({
                          ...prev,
                          technicalDetails: e.target.checked,
                        }))
                      }
                      className="mt-0.5 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                    />
                    <div className="text-[13px] min-w-0">
                      <div className="font-semibold text-[var(--ink)]">
                        Campos vazios da ficha técnica
                      </div>
                      <div className="text-[12px] text-[var(--muted)]">
                        {missingTechSummary.join(' · ')}
                      </div>
                    </div>
                  </label>
                )}
              </div>

              <p className="text-[12.5px] text-[var(--muted)] bg-[var(--bg)] rounded-xl px-3.5 py-2.5 leading-relaxed">
                Seus dados pessoais (Situação de posse, Estado de leitura, Progresso de leitura,
                Avaliação, Favorito, Prateleiras e Anotações) serão preservados.
              </p>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 py-4 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          {selected && (
            <button
              type="button"
              disabled={busy || !hasAnySelectedField}
              onClick={() => void handleConfirmApply()}
              className="soft-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13.5px] cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" strokeWidth={2.5} />
              <span>{busy ? 'Aplicando...' : 'Aplicar dados'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
