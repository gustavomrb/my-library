import { ArrowLeft, Check, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  workAndEditionToExternalBook,
  type ExternalBookMetadata,
  type ExternalEdition,
  type ExternalWork,
  type ExternalWorkSearchResult,
  type MetadataProvider,
  type SearchLangFilter,
} from '@shared/metadata';
import { formatSeriesVolume, type SeriesKnownVolume } from '@shared/series';
import { fetchWorkEditions, searchExternalBooks } from '../lib/books-api';
import {
  buildFallbackFromKnownVolume,
  resolveKnownVolumeEditions,
} from '../lib/series-editions';
import { useExternalCandidateSelection } from '../lib/use-external-candidate-selection';
import { Dialog } from './Dialog';
import { EditionSelector } from './EditionSelector';
import { ExternalWorkResultCard, SearchLanguageToggle } from './ExternalBookResultCard';
import { StatusBanner } from './StatusBanner';

interface EditionsSession {
  source: 'work' | 'isbn' | 'fallback';
  work: ExternalWork;
  providersUsed: MetadataProvider[];
  editions: ExternalEdition[];
  fallbackEdition: ExternalEdition;
  lang: SearchLangFilter;
  selectedEditionId: string;
  matchIsbn: string | null;
  loading: boolean;
  notice: string | null;
  degraded: boolean;
}

export interface SeriesWishlistEditionModalProps {
  seriesName: string;
  volume: SeriesKnownVolume;
  saving?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (candidate: ExternalBookMetadata) => Promise<void> | void;
}

export function SeriesWishlistEditionModal({
  seriesName,
  volume,
  saving = false,
  errorMessage = null,
  onClose,
  onConfirm,
}: SeriesWishlistEditionModalProps) {
  const fallback = buildFallbackFromKnownVolume(volume);
  const [step, setStep] = useState<'editions' | 'search'>('editions');
  const [session, setSession] = useState<EditionsSession>({
    source: 'fallback',
    work: fallback.work,
    providersUsed: [fallback.work.provider],
    editions: [fallback.edition],
    fallbackEdition: fallback.edition,
    lang: 'pt',
    selectedEditionId: fallback.edition.editionId,
    matchIsbn: volume.isbn,
    loading: Boolean(
      (volume.externalProvider === 'hardcover' && volume.externalWorkId) || volume.isbn,
    ),
    notice: null,
    degraded: false,
  });

  const initialSearchQuery = [volume.title, volume.authors[0] ?? ''].filter(Boolean).join(' ').trim();
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [searchLang, setSearchLang] = useState<SearchLangFilter>('pt');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchResults, setSearchResults] = useState<ExternalWorkSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const searchRequestIdRef = useRef(0);
  const {
    selectingKey,
    selectCandidate,
    cancelSelection,
  } = useExternalCandidateSelection();

  const runInitialResolution = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setSession((prev) => ({
      ...prev,
      loading: true,
      notice: null,
      degraded: false,
    }));

    const resolved = await resolveKnownVolumeEditions(volume, 'pt');
    if (requestId !== requestIdRef.current) return;

    const firstId =
      (resolved.matchedEditionId &&
        resolved.editions.find((e) => e.editionId === resolved.matchedEditionId)?.editionId) ??
      resolved.editions[0]?.editionId ??
      resolved.fallbackEdition.editionId;

    setSession({
      source: resolved.source,
      work: resolved.work,
      providersUsed: resolved.providersUsed,
      editions: resolved.editions,
      fallbackEdition: resolved.fallbackEdition,
      lang: resolved.effectiveLang,
      selectedEditionId: firstId,
      matchIsbn: resolved.matchIsbn,
      loading: false,
      notice: resolved.notice,
      degraded: resolved.degraded,
    });
  }, [volume]);

  useEffect(() => {
    void runInitialResolution();
    return () => {
      requestIdRef.current += 1;
      searchRequestIdRef.current += 1;
    };
  }, [runInitialResolution]);

  const executeSearch = useCallback(async (term: string, lang: SearchLangFilter) => {
    const trimmed = term.trim();
    if (!trimmed) {
      setSearchError('Informe um título ou Autor para buscar.');
      return;
    }
    const requestId = ++searchRequestIdRef.current;
    setSearching(true);
    setSearchError(null);
    setSearchWarning(null);
    setHasSearched(true);

    const result = await searchExternalBooks(trimmed, lang);
    if (requestId !== searchRequestIdRef.current) return;

    setSearching(false);
    if (!result.ok) {
      setSearchResults([]);
      setSearchError(result.message);
      return;
    }
    setSearchResults(result.data.results);
    setSearchWarning(result.data.warning ?? null);
  }, []);

  function handleOpenSearchShortcut() {
    cancelSelection();
    setStep('search');
    if (!hasSearched && initialSearchQuery) {
      void executeSearch(initialSearchQuery, searchLang);
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void executeSearch(searchQuery, searchLang);
  }

  function handlePickSearchWork(entry: ExternalWorkSearchResult) {
    const requestId = ++requestIdRef.current;
    const shouldFetch = entry.work.provider === 'hardcover';
    setStep('editions');
    setSession({
      source: 'work',
      work: entry.work,
      providersUsed: entry.providersUsed,
      editions: [entry.recommendedEdition],
      fallbackEdition: entry.recommendedEdition,
      lang: searchLang,
      selectedEditionId: entry.recommendedEdition.editionId,
      matchIsbn: null,
      loading: shouldFetch,
      notice: null,
      degraded: false,
    });

    if (!shouldFetch) return;

    void fetchWorkEditions(entry.work.provider, entry.work.workId, searchLang).then((res) => {
      if (requestId !== requestIdRef.current) return;
      if (!res.ok) {
        setSession((prev) => ({
          ...prev,
          editions: [prev.fallbackEdition],
          selectedEditionId: prev.fallbackEdition.editionId,
          loading: false,
          notice: res.message,
          degraded: true,
        }));
        return;
      }
      setSession((prev) => ({
        ...prev,
        work: res.data.work,
        providersUsed: res.data.providersUsed,
        editions: res.data.editions.length > 0 ? res.data.editions : [prev.fallbackEdition],
        selectedEditionId:
          res.data.editions[0]?.editionId ?? prev.fallbackEdition.editionId,
        loading: false,
        notice: res.data.warning ?? null,
        degraded: false,
      }));
    });
  }

  function handleConfirmEdition(edition: ExternalEdition) {
    const candidate = workAndEditionToExternalBook(
      session.work,
      edition,
      session.providersUsed,
    );
    void selectCandidate(candidate, (resolved) => {
      void onConfirm(resolved);
    });
  }

  const busy = saving || selectingKey !== null;
  const volumeLabel =
    volume.volumeNumber !== null
      ? `${seriesName} · Vol. ${formatSeriesVolume(volume.volumeNumber)}`
      : seriesName;
  const emphasizeShortcut = session.source === 'fallback' || session.degraded;

  return (
    <Dialog
      open
      titleId="series-wishlist-edition-title"
      sheetOnMobile
      busy={busy}
      onClose={onClose}
      dialogClassName="w-full max-w-[760px] max-h-[90dvh] flex flex-col bg-[var(--surface)] border border-[var(--border-strong)] rounded-t-[26px] sm:rounded-[26px] shadow-[var(--shadow-popover)] overflow-hidden"
    >
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--border)] shrink-0">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-[var(--accent-dark)] truncate">
            {volumeLabel}
          </p>
          <h2
            id="series-wishlist-edition-title"
            className="font-display text-[20px] font-bold tracking-[-0.02em] text-[var(--ink)]"
          >
            {step === 'search' ? 'Buscar Obra por título e Autor' : 'Escolher Edição'}
          </h2>
          <p className="text-[13px] text-[var(--muted)] mt-0.5">
            {step === 'search'
              ? 'Selecione a Obra desejada para escolher a Edição e salvar na Lista de desejos.'
              : 'Escolha a Edição para salvar este volume na Lista de desejos.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Fechar"
          className="w-11 h-11 md:w-9 md:h-9 rounded-xl bg-[var(--bg)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] grid place-items-center transition-colors shrink-0 cursor-pointer disabled:opacity-60"
        >
          <X aria-hidden="true" className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {errorMessage && <StatusBanner tone="error" message={errorMessage} />}

        {step === 'search' ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setStep('editions')}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4" />
              <span>Voltar para Edições</span>
            </button>

            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  aria-label="Buscar Obra por título ou Autor"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="soft-input !pl-10"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Search aria-hidden="true" className="w-4 h-4" />
                <span>{searching ? 'Buscando...' : 'Buscar'}</span>
              </button>
            </form>

            <SearchLanguageToggle
              value={searchLang}
              onChange={(next) => {
                setSearchLang(next);
                if (searchQuery.trim()) void executeSearch(searchQuery, next);
              }}
              ariaLabel="Idioma da busca"
              compact
            />

            {searchError && <StatusBanner tone="error" message={searchError} />}
            {searchWarning && <StatusBanner tone="info" message={searchWarning} />}

            {searching && (
              <div aria-busy="true" className="space-y-3">
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div key={idx} className="h-24 rounded-[20px] bg-[var(--soft)]/60 animate-pulse" />
                ))}
              </div>
            )}

            {!searching && hasSearched && !searchError && searchResults.length === 0 && (
              <div className="rounded-[20px] border border-[var(--border)] bg-[var(--bg)] p-5 text-center space-y-2">
                <p className="text-[14px] font-semibold text-[var(--ink)]">
                  Nenhuma Obra encontrada
                </p>
                <p className="text-[13px] text-[var(--muted)]">
                  Você pode voltar e salvar usando os dados básicos do volume.
                </p>
              </div>
            )}

            {!searching && searchResults.length > 0 && (
              <ul aria-label="Resultados da busca de Obras" className="space-y-3">
                {searchResults.map((entry) => (
                  <li key={`${entry.work.provider}:${entry.work.workId}`}>
                    <ExternalWorkResultCard
                      work={entry.work}
                      recommendedEdition={entry.recommendedEdition}
                      actions={
                        <button
                          type="button"
                          onClick={() => handlePickSearchWork(entry)}
                          className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 md:py-1.5 text-[13px] cursor-pointer"
                        >
                          <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.4} />
                          <span>Escolher</span>
                        </button>
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <EditionSelector
            work={session.work}
            editions={session.editions}
            lang={session.lang}
            onChangeLang={(nextLang) =>
              setSession((prev) => ({ ...prev, lang: nextLang }))
            }
            selectedEditionId={session.selectedEditionId}
            onSelectedEditionIdChange={(editionId) =>
              setSession((prev) => ({ ...prev, selectedEditionId: editionId }))
            }
            onConfirm={handleConfirmEdition}
            showHeading={false}
            confirmLabel="Lista de desejos"
            busy={busy}
            loading={session.loading}
            matchIsbn={session.matchIsbn}
            noticeBanner={
              session.notice ? (
                <StatusBanner
                  tone="info"
                  message={session.notice}
                  action={
                    session.degraded ? (
                      <button
                        type="button"
                        onClick={() => void runInitialResolution()}
                        className="min-h-[44px] md:min-h-0 px-3.5 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                      >
                        Tentar novamente
                      </button>
                    ) : undefined
                  }
                />
              ) : undefined
            }
            footer={
              <div
                className={[
                  'rounded-[20px] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                  emphasizeShortcut
                    ? 'bg-[var(--star-bg)] border border-[var(--star)]/30'
                    : 'bg-[var(--bg)] border border-[var(--border)]',
                ].join(' ')}
              >
                <p className="text-[13px] text-[var(--ink-2)]">
                  {emphasizeShortcut
                    ? 'Quer mais opções de Edição? Busque esta Obra por título e Autor.'
                    : 'Não é a Obra que você procura?'}
                </p>
                <button
                  type="button"
                  onClick={handleOpenSearchShortcut}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors shrink-0 cursor-pointer"
                >
                  <Search aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Buscar esta Obra por título e Autor</span>
                </button>
              </div>
            }
          />
        )}
      </div>
    </Dialog>
  );
}
