import { Camera, Check, Image as ImageIcon, Loader2, Search, Type, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { CoverSource } from '@shared/books';
import type { ExternalCoverOption } from '@shared/covers';
import { METADATA_PROVIDER_LABELS } from '@shared/metadata';
import { useSync } from '../context/SyncContext';
import { compressCoverImage, type CompressedCoverResult } from '../lib/cover-compression';
import { searchExternalCovers } from '../lib/covers-api';
import { BookCover } from './BookCover';
import { Dialog } from './Dialog';
import { StatusBanner } from './StatusBanner';

export interface ChangeCoverModalProps {
  bookTitle: string;
  bookAuthors: string[];
  currentCoverUrl: string | null;
  currentCoverSource: CoverSource;
  initialQuery?: string;
  busy?: boolean;
  onSelectExternalCover: (coverUrl: string) => Promise<boolean> | boolean;
  onSelectUploadedCover: (compressed: CompressedCoverResult) => Promise<boolean> | boolean;
  onSelectTypographicCover: () => Promise<boolean> | boolean;
  onClose: () => void;
}

export function ChangeCoverModal({
  bookTitle,
  bookAuthors,
  currentCoverUrl,
  currentCoverSource,
  initialQuery,
  busy = false,
  onSelectExternalCover,
  onSelectUploadedCover,
  onSelectTypographicCover,
  onClose,
}: ChangeCoverModalProps) {
  const { isOnline } = useSync();
  const defaultQuery =
    initialQuery?.trim() ||
    [bookTitle.trim(), bookAuthors[0]?.trim()].filter(Boolean).join(' ').trim();

  const [query, setQuery] = useState(defaultQuery);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [options, setOptions] = useState<ExternalCoverOption[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [applyingAction, setApplyingAction] = useState<'external' | 'upload' | 'typographic' | null>(
    null,
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);

  const isBusy = busy || compressing || applyingAction !== null;

  const executeSearch = useCallback(async (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) {
      setSearchError('Digite um título, Autor ou ISBN para buscar capas.');
      return;
    }

    const requestId = ++requestIdRef.current;
    setSearching(true);
    setSearchError(null);
    setSearchWarning(null);
    setHasSearched(true);

    const response = await searchExternalCovers(trimmed);
    if (requestId !== requestIdRef.current) return;

    setSearching(false);
    if (!response.ok) {
      setOptions([]);
      setSearchWarning(null);
      setSearchError(response.message);
      return;
    }

    setOptions(response.data.results);
    setSearchWarning(response.data.warning ?? null);
  }, []);

  useEffect(() => {
    if (defaultQuery && isOnline) {
      void executeSearch(defaultQuery);
    }
  }, [defaultQuery, executeSearch, isOnline]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void executeSearch(query);
  }

  async function runCoverAction(
    kind: 'external' | 'upload' | 'typographic',
    task: () => Promise<boolean> | boolean,
    fallbackMessage: string,
  ) {
    setActionError(null);
    setApplyingAction(kind);
    try {
      const ok = await task();
      if (ok) {
        onClose();
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : fallbackMessage);
    } finally {
      setApplyingAction(null);
    }
  }

  async function handleSelectExternal(coverUrl: string) {
    if (isBusy) return;
    await runCoverAction(
      'external',
      () => onSelectExternalCover(coverUrl),
      'Não foi possível aplicar a capa externa.',
    );
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isBusy) return;

    setActionError(null);
    setCompressing(true);
    let compressed: CompressedCoverResult;
    try {
      compressed = await compressCoverImage(file);
    } catch (error) {
      setCompressing(false);
      setActionError(
        error instanceof Error
          ? error.message
          : 'Não foi possível comprimir a imagem selecionada.',
      );
      return;
    }
    setCompressing(false);

    await runCoverAction(
      'upload',
      () => onSelectUploadedCover(compressed),
      'Não foi possível enviar a imagem da capa.',
    );
  }

  async function handleSelectTypographic() {
    if (isBusy) return;
    await runCoverAction(
      'typographic',
      () => onSelectTypographicCover(),
      'Não foi possível voltar para a capa tipográfica.',
    );
  }

  return (
    <Dialog
      titleId="change-cover-modal-title"
      busy={isBusy}
      sheetOnMobile
      dialogClassName="w-full max-w-[680px] max-h-[88vh] flex flex-col rounded-t-[26px] sm:rounded-[24px] bg-[var(--surface)] border border-[var(--border-strong)] shadow-[var(--shadow-card)] overflow-hidden"
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[var(--border)]">
        <div className="min-w-0">
          <h2
            id="change-cover-modal-title"
            className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
          >
            Trocar capa
          </h2>
          <p className="text-[12px] text-[var(--muted)] truncate">
            {bookTitle || 'Escolha uma capa externa, envie uma foto ou use a capa tipográfica'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={isBusy}
          aria-label="Fechar"
          className="w-11 h-11 md:w-8 md:h-8 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
        {!isOnline && (
          <StatusBanner
            tone="info"
            message="Você está sem conexão. Buscar capas externas ou enviar foto precisa de internet, mas você ainda pode usar a capa tipográfica."
          />
        )}
        {actionError && <StatusBanner tone="error" message={actionError} />}

        {/* Caminhos rápidos: Foto da câmera/galeria e Capa tipográfica */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-3.5 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[var(--soft)] text-[var(--accent-dark)] grid place-items-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div>
                <h3 className="text-[14px] font-bold text-[var(--ink)]">
                  Foto da câmera ou galeria
                </h3>
                <p className="text-[12px] text-[var(--muted)] leading-snug">
                  Comprimida automaticamente (máx. 600px, até 300 KB).
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                aria-label="Enviar foto da capa"
                onChange={(event) => void handleFileChange(event)}
                disabled={isBusy}
                className="sr-only"
              />
              <button
                type="button"
                disabled={isBusy || !isOnline}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer disabled:opacity-60"
              >
                {compressing || applyingAction === 'upload' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{compressing ? 'Comprimindo...' : 'Enviando...'}</span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Escolher imagem</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/60 p-3.5 flex items-center gap-3.5">
            <div className="w-[42px] shrink-0">
              <BookCover
                title={bookTitle || 'Livro'}
                authors={bookAuthors.length > 0 ? bookAuthors : ['Autor']}
                coverUrl={null}
                coverSource="typographic"
                compact
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div>
                <h3 className="text-[14px] font-bold text-[var(--ink)]">Capa tipográfica</h3>
                <p className="text-[12px] text-[var(--muted)] leading-snug">
                  Estilo editorial suave com título e Autor.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy || currentCoverSource === 'typographic'}
                onClick={() => void handleSelectTypographic()}
                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer disabled:opacity-60"
              >
                {applyingAction === 'typographic' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Aplicando...</span>
                  </>
                ) : currentCoverSource === 'typographic' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--accent-dark)]" />
                    <span>Em uso</span>
                  </>
                ) : (
                  <>
                    <Type className="w-3.5 h-3.5" />
                    <span>Usar capa tipográfica</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Busca externa de capas */}
        <section aria-label="Buscar capas externas" className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-[14px] font-bold text-[var(--ink)]">
              Buscar capa nas bases externas
            </h3>
            <p className="text-[12px] text-[var(--muted)]">
              Resultados combinados da Hardcover, Google Books e Open Library.
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Título, Autor ou ISBN..."
                aria-label="Buscar capa externa"
                disabled={isBusy}
                className="w-full pl-9 pr-3 py-2 rounded-xl text-[14px] bg-[var(--bg)] border border-[var(--border)] text-[var(--ink)] placeholder:text-[var(--muted)]/80 outline-2 outline-transparent focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/30"
              />
            </div>
            <button
              type="submit"
              disabled={searching || isBusy}
              className="soft-btn-primary min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] shrink-0 cursor-pointer disabled:opacity-60"
            >
              {searching ? 'Buscando...' : 'Buscar'}
            </button>
          </form>

          {searchError && <StatusBanner tone="error" message={searchError} />}
          {searchWarning && <StatusBanner tone="info" message={searchWarning} />}

          {searching ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 pt-1">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="space-y-1.5 animate-pulse">
                  <div className="aspect-[2/3] rounded-[var(--radius-cover)] bg-[var(--soft)]" />
                  <div className="h-3 w-3/4 rounded bg-[var(--soft)]/80" />
                </div>
              ))}
            </div>
          ) : options.length > 0 ? (
            <ul
              aria-label="Opções de capa externa"
              className="grid grid-cols-3 sm:grid-cols-4 gap-3 pt-1"
            >
              {options.map((option) => {
                const isSelected =
                  currentCoverSource === 'external' && currentCoverUrl === option.coverUrl;
                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Escolher capa de ${option.title} (${METADATA_PROVIDER_LABELS[option.provider]})`}
                      onClick={() => void handleSelectExternal(option.coverUrl)}
                      className={[
                        'group w-full text-left rounded-xl p-1.5 transition-[background-color,box-shadow,opacity] cursor-pointer disabled:opacity-60',
                        isSelected
                          ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-tint)]/50'
                          : 'hover:bg-[var(--soft)]/60',
                      ].join(' ')}
                    >
                      <div className="relative">
                        <BookCover
                          title={option.title}
                          authors={option.authors}
                          coverUrl={option.coverUrl}
                          coverSource="external"
                          compact
                        />
                        {isSelected && (
                          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--surface)] grid place-items-center shadow-[var(--shadow-badge)]">
                            <Check className="w-3 h-3" strokeWidth={3} />
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-[13px] font-semibold text-[var(--ink)] line-clamp-1">
                        {option.title}
                      </p>
                      <p className="text-[12px] text-[var(--muted)] line-clamp-1">
                        {METADATA_PROVIDER_LABELS[option.provider]}
                        {option.publishedYear ? ` · ${option.publishedYear}` : ''}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : hasSearched && !searchError ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/50 p-5 text-center space-y-1">
              <p className="text-[14px] font-semibold text-[var(--ink)]">
                Nenhuma capa encontrada
              </p>
              <p className="text-[12px] text-[var(--muted)]">
                Tente buscar apenas pelo título ou envie uma foto da câmera/galeria acima.
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </Dialog>
  );
}
