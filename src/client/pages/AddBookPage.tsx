import {
  ArrowLeft,
  BookCheck,
  Check,
  ExternalLink,
  Image as ImageIcon,
  PenLine,
  ScanBarcode,
  Search,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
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
  looksLikeIsbnQuery,
  normalizeIsbn,
  workAndEditionToExternalBook,
  type ExternalBookMetadata,
  type ExternalBookSeriesMetadata,
  type ExternalEdition,
  type ExternalWork,
  type ExternalWorkSearchResult,
  type MetadataProvider,
  type SearchLangFilter,
} from '@shared/metadata';
import {
  formatSeriesVolume,
  normalizeSeriesName,
  type DetectedKnownVolume,
  type Series,
} from '@shared/series';
import type { Shelf } from '@shared/shelves';
import { BookCover } from '../components/BookCover';

const BarcodeScannerModal = lazy(() =>
  import('../components/BarcodeScannerModal').then((m) => ({ default: m.BarcodeScannerModal })),
);
const ChangeCoverModal = lazy(() =>
  import('../components/ChangeCoverModal').then((m) => ({ default: m.ChangeCoverModal })),
);
import {
  BookMetadataFields,
  createEmptyBookFormState,
  externalBookToFormState,
  getBookFormFieldId,
  parseBookFormState,
  type BookFormErrorField,
  type BookFormState,
} from '../components/BookMetadataFields';
import { EditionSelector } from '../components/EditionSelector';
import {
  ExternalRatingBadge,
  ExternalWorkResultCard,
  SearchLanguageToggle,
} from '../components/ExternalBookResultCard';
import {
  ScanFallbackCard,
  ScannedDuplicateAlert,
  type ScanFallbackState,
} from '../components/ScannedBookFeedback';
import { ShelfSelector } from '../components/ShelfSelector';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { useSync } from '../context/SyncContext';
import { OWNERSHIP_PILL_STYLE } from '../lib/book-ui';
import {
  createBook,
  fetchBootstrap,
  fetchWorkEditions,
  lookupExternalBookByIsbn,
  searchExternalBooks,
} from '../lib/books-api';
import type { CompressedCoverResult } from '../lib/cover-compression';
import { uploadBookCover } from '../lib/covers-api';
import { useExternalCandidateSelection } from '../lib/use-external-candidate-selection';
import { detectSeries } from '../lib/series-api';
import {
  buildFallbackFromKnownVolume,
  resolveKnownVolumeEditions,
} from '../lib/series-editions';
import { insertShelfSorted } from '../lib/shelf-ui';
import { createShelf } from '../lib/shelves-api';

interface PrefillKnownVolumeState {
  title: string;
  authors: string[];
  isbn: string | null;
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  externalProvider?: MetadataProvider | null;
  externalWorkId?: string | null;
  seriesName: string;
  seriesVolume: number | null;
}

interface SeriesPrefillContextState {
  seriesName: string;
  seriesVolume: number | null;
  knownVolume: PrefillKnownVolumeState;
  viaShortcut: boolean;
  source: 'work' | 'isbn' | 'fallback';
}

interface AddBookLocationState {
  prefillKnownVolume?: PrefillKnownVolumeState;
}

function resolveInitialOwnership(param: string | null): OwnershipStatus {
  if (param && (OWNERSHIP_STATUSES as readonly string[]).includes(param)) {
    return param as OwnershipStatus;
  }
  return 'no_acervo';
}

type AddMode = 'search' | 'editions' | 'confirm';

interface IsbnContextState {
  isbn: string;
  keepInformedIsbn: boolean;
  fromScanner: boolean;
  existingBook: Book | null;
  viaShortcut: boolean;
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
}

type PendingCoverState =
  | { kind: 'typographic' }
  | { kind: 'external'; url: string }
  | { kind: 'upload'; blob: Blob; filename: string; previewUrl: string };

interface ConfirmSessionState {
  sessionKey: number;
  selectedExternal: ExternalBookMetadata | null;
  pendingCover: PendingCoverState;
  manualPrefilledIsbn: boolean;
  fromScanner: boolean;
  scannedDuplicate: Book | null;
}

const INITIAL_CONFIRM_SESSION: ConfirmSessionState = {
  sessionKey: 0,
  selectedExternal: null,
  pendingCover: { kind: 'typographic' },
  manualPrefilledIsbn: false,
  fromScanner: false,
  scannedDuplicate: null,
};

export function AddBookPage() {
  const { isOnline } = useSync();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as AddBookLocationState | null;
  const [searchParams] = useSearchParams();
  const initialOwnership = resolveInitialOwnership(searchParams.get('posse'));
  const initialQueryParam = searchParams.get('q')?.trim() ?? '';

  const [mode, setMode] = useState<AddMode>('search');
  const [query, setQuery] = useState(initialQueryParam);
  const [lang, setLang] = useState<SearchLangFilter>('pt');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [lastSearchedWasIsbn, setLastSearchedWasIsbn] = useState(false);
  const [results, setResults] = useState<ExternalWorkSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [editionsSession, setEditionsSession] = useState<EditionsSessionState | null>(null);
  const [isbnContext, setIsbnContext] = useState<IsbnContextState | null>(null);
  const [seriesPrefillContext, setSeriesPrefillContext] =
    useState<SeriesPrefillContextState | null>(null);
  const editionsRequestIdRef = useRef(0);

  const [libraryBooks, setLibraryBooks] = useState<Book[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [selectedShelfIds, setSelectedShelfIds] = useState<string[]>([]);
  const [prefilledExternalRating, setPrefilledExternalRating] = useState<{
    rating: number | null;
    count: number | null;
    source: MetadataProvider | null;
  }>({ rating: null, count: null, source: null });

  const [seriesDetecting, setSeriesDetecting] = useState(false);
  const [seriesSuggested, setSeriesSuggested] = useState(false);
  const [seriesWarning, setSeriesWarning] = useState<string | null>(null);
  const [detectedSeriesInfo, setDetectedSeriesInfo] = useState<{
    seriesName: string;
    knownVolumes: DetectedKnownVolume[];
  } | null>(null);
  const seriesManuallyEditedRef = useRef(false);
  const detectAbortRef = useRef<AbortController | null>(null);
  const consumedPrefillRef = useRef(false);

  const [confirmSession, setConfirmSession] = useState<ConfirmSessionState>(
    INITIAL_CONFIRM_SESSION,
  );
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerBanner, setScannerBanner] = useState<{
    tone: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const initialFormJsonRef = useRef<string>('');
  const [changeCoverOpen, setChangeCoverOpen] = useState(false);
  const [busyScannedIsbn, setBusyScannedIsbn] = useState<string | null>(null);
  const [scanFallback, setScanFallback] = useState<ScanFallbackState | null>(null);
  const [form, setForm] = useState<BookFormState>(() =>
    createEmptyBookFormState(initialOwnership),
  );
  const [savingAction, setSavingAction] = useState<'save' | 'save_and_scan' | null>(null);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(null);
  const [invalidField, setInvalidField] = useState<BookFormErrorField | null>(null);
  const feedbackId = 'add-book-feedback';

  const {
    sessionKey: formSessionKey,
    selectedExternal,
    pendingCover,
    manualPrefilledIsbn,
    fromScanner,
    scannedDuplicate,
  } = confirmSession;
  const saving = savingAction !== null;
  const {
    selectingKey: selectingExternalKey,
    selectCandidate: selectExternalCandidate,
    cancelSelection: cancelExternalSelection,
  } = useExternalCandidateSelection();
  const searchRequestIdRef = useRef(0);

  useEffect(() => {
    if (pendingCover.kind !== 'upload') return;
    const objectUrl = pendingCover.previewUrl;
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [pendingCover]);

  const cancelBackgroundSeriesDetection = useCallback(() => {
    detectAbortRef.current?.abort();
    detectAbortRef.current = null;
    setSeriesDetecting(false);
  }, []);

  useEffect(() => {
    return () => {
      detectAbortRef.current?.abort();
    };
  }, []);

  const triggerBackgroundSeriesDetection = useCallback(
    (input: {
      title: string;
      authors: string[];
      language: string | null;
      externalWorkId?: string | null;
    }) => {
      const title = input.title.trim();
      const authors = input.authors.map((a) => a.trim()).filter(Boolean);
      if (!title || authors.length === 0) return;

      cancelBackgroundSeriesDetection();
      const controller = new AbortController();
      detectAbortRef.current = controller;
      setSeriesDetecting(true);

      void detectSeries(
        {
          title,
          authors,
          language: input.language,
          ...(input.externalWorkId ? { externalWorkId: input.externalWorkId } : {}),
        },
        controller.signal,
      ).then((response) => {
          if (controller.signal.aborted) return;
          setSeriesDetecting(false);
          if (!response.ok) {
            return;
          }
          if (response.data.warning) {
            setSeriesWarning(response.data.warning);
            return;
          }
          if (!response.data.found || !response.data.seriesName) {
            return;
          }
          if (seriesManuallyEditedRef.current) {
            return;
          }
          const detectedName = response.data.seriesName;
          const detectedVol =
            response.data.volumeNumber !== null
              ? formatSeriesVolume(response.data.volumeNumber)
              : '';
          setForm((prev) => ({
            ...prev,
            seriesName: prev.seriesName.trim() ? prev.seriesName : detectedName,
            seriesVolume: prev.seriesVolume.trim() ? prev.seriesVolume : detectedVol,
          }));
          setSeriesSuggested(true);
          setDetectedSeriesInfo({
            seriesName: detectedName,
            knownVolumes: response.data.knownVolumes,
          });
        },
      );
    },
    [cancelBackgroundSeriesDetection],
  );

  const startConfirmSession = useCallback(
    (
      next: Omit<ConfirmSessionState, 'sessionKey'>,
      nextForm: BookFormState,
      options: {
        detectInBackground?: boolean;
        prefilledSeries?: ExternalBookSeriesMetadata | null;
      } = {},
    ) => {
      cancelBackgroundSeriesDetection();
      seriesManuallyEditedRef.current = false;
      setSeriesWarning(null);
      if (options.prefilledSeries) {
        setSeriesSuggested(true);
        setDetectedSeriesInfo({
          seriesName: options.prefilledSeries.seriesName,
          knownVolumes: options.prefilledSeries.knownVolumes,
        });
      } else {
        setSeriesSuggested(false);
        setDetectedSeriesInfo(null);
      }
      setPrefilledExternalRating({ rating: null, count: null, source: null });
      setConfirmSession((prev) => ({
        ...next,
        sessionKey: prev.sessionKey + 1,
      }));
      setScanFallback(null);
      setForm(nextForm);
      initialFormJsonRef.current = JSON.stringify(nextForm);
      setConfirmDiscard(false);
      setFeedback(null);
      setInvalidField(null);
      setMode('confirm');

      if (options.detectInBackground && !nextForm.seriesName.trim() && isOnline) {
        triggerBackgroundSeriesDetection({
          title: nextForm.title,
          authors: nextForm.authors,
          language: nextForm.language.trim() || null,
          externalWorkId:
            next.selectedExternal?.provider === 'hardcover'
              ? next.selectedExternal.externalId
              : null,
        });
      }
    },
    [cancelBackgroundSeriesDetection, isOnline, triggerBackgroundSeriesDetection],
  );

  const loadSeriesKnownVolumeEditions = useCallback((prefill: PrefillKnownVolumeState) => {
    const requestId = ++editionsRequestIdRef.current;
    const fallback = buildFallbackFromKnownVolume(prefill);
    const shouldResolveExternally = Boolean(
      (prefill.externalProvider === 'hardcover' && prefill.externalWorkId) || prefill.isbn,
    );

    setSeriesPrefillContext({
      seriesName: prefill.seriesName,
      seriesVolume: prefill.seriesVolume,
      knownVolume: prefill,
      viaShortcut: false,
      source: 'fallback',
    });
    setIsbnContext(null);
    setFeedback(null);
    setEditionsSession({
      work: fallback.work,
      providersUsed: [fallback.work.provider],
      editions: [fallback.edition],
      fallbackEdition: fallback.edition,
      lang: 'pt',
      selectedEditionId: fallback.edition.editionId,
      loading: shouldResolveExternally,
      notice: null,
      degraded: false,
    });
    setMode('editions');

    void resolveKnownVolumeEditions(prefill, 'pt').then((resolved) => {
      if (requestId !== editionsRequestIdRef.current) return;
      const firstId =
        (resolved.matchedEditionId &&
          resolved.editions.find((ed) => ed.editionId === resolved.matchedEditionId)?.editionId) ??
        resolved.editions[0]?.editionId ??
        resolved.fallbackEdition.editionId;

      setSeriesPrefillContext((prev) =>
        prev ? { ...prev, source: resolved.source } : prev,
      );
      setEditionsSession({
        work: resolved.work,
        providersUsed: resolved.providersUsed,
        editions: resolved.editions,
        fallbackEdition: resolved.fallbackEdition,
        lang: resolved.effectiveLang,
        selectedEditionId: firstId,
        loading: false,
        notice: resolved.notice,
        degraded: resolved.degraded,
      });
    });
  }, []);

  useEffect(() => {
    const prefill = locationState?.prefillKnownVolume;
    if (!prefill || consumedPrefillRef.current) return;
    consumedPrefillRef.current = true;
    loadSeriesKnownVolumeEditions(prefill);
  }, [loadSeriesKnownVolumeEditions, locationState]);

  useEffect(() => {
    let active = true;
    async function loadLibraryContext() {
      const result = await fetchBootstrap();
      if (!active || !result.ok) return;
      setLibraryBooks(result.data.books);
      setShelves(result.data.shelves);
      setSeriesList(result.data.series);
    }
    void loadLibraryContext();
    return () => {
      active = false;
    };
  }, []);

  const openIsbnEditionsSession = useCallback(
    (
      isbn: string,
      data: {
        work: ExternalWork;
        editions: ExternalEdition[];
        matchedEditionId: string | null;
        effectiveLang: SearchLangFilter;
        providersUsed: MetadataProvider[];
        warning?: string;
      },
      options: { fromScanner: boolean },
    ) => {
      const matchedEdition =
        data.editions.find((ed) => ed.editionId === data.matchedEditionId) ?? data.editions[0]!;
      const existing = findExistingLibraryBook(
        {
          title: data.work.title,
          authors: data.work.authors,
          isbn: matchedEdition.isbn ?? isbn,
        },
        libraryBooks,
      );

      setIsbnContext({
        isbn,
        keepInformedIsbn: true,
        fromScanner: options.fromScanner,
        existingBook: existing,
        viaShortcut: false,
      });
      setScanFallback(null);
      setFeedback(null);
      setEditionsSession({
        work: data.work,
        providersUsed: data.providersUsed,
        editions: data.editions,
        fallbackEdition: matchedEdition,
        lang: data.effectiveLang,
        selectedEditionId: matchedEdition.editionId,
        loading: false,
        notice: data.warning ?? null,
        degraded: false,
      });
      setMode('editions');
    },
    [libraryBooks],
  );

  const executeSearch = useCallback(
    async (
      term: string,
      nextLang: SearchLangFilter,
      options: { preserveIsbnContext?: boolean } = {},
    ) => {
      const trimmed = term.trim();
      if (!trimmed) {
        setSearchError('Digite um título, Autor ou ISBN para buscar.');
        return;
      }

      const requestId = ++searchRequestIdRef.current;
      cancelExternalSelection();
      setSearching(true);
      setSearchError(null);
      setSearchWarning(null);
      setHasSearched(true);
      setLastSearchedQuery(trimmed);

      if (looksLikeIsbnQuery(trimmed)) {
        const normalized = normalizeIsbn(trimmed) ?? trimmed;
        setLastSearchedQuery(normalized);
        setLastSearchedWasIsbn(true);
        const isbnResponse = await lookupExternalBookByIsbn(normalized, nextLang);
        if (requestId !== searchRequestIdRef.current) return;
        setSearching(false);
        if (!isbnResponse.ok) {
          setResults([]);
          setSearchError(isbnResponse.message);
          return;
        }
        if (!isbnResponse.data.work || isbnResponse.data.editions.length === 0) {
          setResults([]);
          setSearchWarning(isbnResponse.data.warning ?? null);
          return;
        }
        setResults([]);
        setSearchWarning(null);
        openIsbnEditionsSession(
          normalized,
          {
            work: isbnResponse.data.work,
            editions: isbnResponse.data.editions,
            matchedEditionId: isbnResponse.data.matchedEditionId,
            effectiveLang: isbnResponse.data.effectiveLang,
            providersUsed: isbnResponse.data.providersUsed,
            warning: isbnResponse.data.warning,
          },
          { fromScanner: false },
        );
        return;
      }

      setLastSearchedWasIsbn(false);
      if (!options.preserveIsbnContext) {
        setIsbnContext((prev) => (prev?.viaShortcut ? prev : null));
      }

      const response = await searchExternalBooks(trimmed, nextLang);
      if (requestId !== searchRequestIdRef.current) return;

      setSearching(false);
      if (!response.ok) {
        setResults([]);
        setSearchError(response.message);
        return;
      }

      setResults(response.data.results);
      setSearchWarning(response.data.warning ?? null);
    },
    [cancelExternalSelection, openIsbnEditionsSession],
  );

  useEffect(() => {
    if (initialQueryParam && isOnline) {
      void executeSearch(initialQueryParam, 'pt');
    }
  }, [executeSearch, initialQueryParam, isOnline]);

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

    startConfirmSession(
      {
        selectedExternal: null,
        pendingCover: { kind: 'typographic' },
        manualPrefilledIsbn: isIsbnPrefill,
        fromScanner: false,
        scannedDuplicate: null,
      },
      base,
    );
  }

  function openManualFormFromScan(isbn: string, existingBook: Book | null = null) {
    const normalized = normalizeIsbn(isbn) ?? isbn.trim();
    const base = createEmptyBookFormState('no_acervo');
    base.isbn = normalized;
    base.formats = ['fisico'];

    setScannerOpen(false);
    startConfirmSession(
      {
        selectedExternal: null,
        pendingCover: { kind: 'typographic' },
        manualPrefilledIsbn: true,
        fromScanner: true,
        scannedDuplicate: existingBook,
      },
      base,
    );
  }

  function handleOpenScanner() {
    setFeedback(null);
    setScanFallback(null);
    setScannerBanner(null);
    setScannerOpen(true);
  }

  const handleBarcodeDetected = useCallback(
    async (rawCode: string) => {
      const scannedIsbn = normalizeIsbn(rawCode) ?? rawCode.trim();
      setBusyScannedIsbn(scannedIsbn);
      setScanFallback(null);
      setFeedback(null);

      const response = await lookupExternalBookByIsbn(scannedIsbn, 'pt');
      setBusyScannedIsbn(null);
      setScannerOpen(false);

      if (response.ok && response.data.work && response.data.editions.length > 0) {
        openIsbnEditionsSession(
          scannedIsbn,
          {
            work: response.data.work,
            editions: response.data.editions,
            matchedEditionId: response.data.matchedEditionId,
            effectiveLang: response.data.effectiveLang,
            providersUsed: response.data.providersUsed,
            warning: response.data.warning,
          },
          { fromScanner: true },
        );
        return;
      }

      if (response.ok && response.data.warning) {
        setSearchWarning(response.data.warning);
      }

      const existingByIsbn = findExistingLibraryBook(
        { title: '', authors: [], isbn: scannedIsbn },
        libraryBooks,
      );

      setScanFallback({
        isbn: scannedIsbn,
        reason: response.ok ? 'not_found' : 'network_error',
        message: response.ok
          ? `Não encontramos o ISBN ${scannedIsbn} nas bases externas. Você pode cadastrar este Livro manualmente já com ISBN e Físico preenchidos.`
          : `Não foi possível consultar o ISBN ${scannedIsbn} nas bases externas (sem conexão ou serviço indisponível). Você pode cadastrar manualmente já com ISBN e Físico preenchidos.`,
        existingBook: existingByIsbn,
      });
    },
    [libraryBooks, openIsbnEditionsSession],
  );

  function loadWorkEditions(work: ExternalWork, requestLang: SearchLangFilter) {
    const requestId = ++editionsRequestIdRef.current;

    void fetchWorkEditions(work.provider, work.workId, requestLang).then((res) => {
      if (requestId !== editionsRequestIdRef.current) return;
      if (!res.ok) {
        setEditionsSession((prev) =>
          prev
            ? {
                ...prev,
                editions: [prev.fallbackEdition],
                selectedEditionId: prev.fallbackEdition.editionId,
                loading: false,
                notice: res.message,
                degraded: true,
              }
            : prev,
        );
        return;
      }

      setEditionsSession((prev) => {
        if (!prev) return prev;
        const firstId = res.data.editions[0]?.editionId ?? prev.selectedEditionId;
        return {
          ...prev,
          work: res.data.work,
          providersUsed: res.data.providersUsed,
          editions: res.data.editions.length > 0 ? res.data.editions : [prev.fallbackEdition],
          selectedEditionId: firstId,
          loading: false,
          notice: res.data.warning ?? null,
          degraded: false,
        };
      });
    });
  }

  function handleOpenWorkEditions(entry: ExternalWorkSearchResult) {
    cancelExternalSelection();
    setFeedback(null);
    const shouldFetchOnDemand = entry.work.provider === 'hardcover';

    setEditionsSession({
      work: entry.work,
      providersUsed: entry.providersUsed,
      editions: [entry.recommendedEdition],
      fallbackEdition: entry.recommendedEdition,
      lang,
      selectedEditionId: entry.recommendedEdition.editionId,
      loading: shouldFetchOnDemand,
      notice: null,
      degraded: false,
    });
    setMode('editions');

    if (!shouldFetchOnDemand) {
      return;
    }

    loadWorkEditions(entry.work, lang);
  }

  function handleRetryWorkEditions() {
    if (!editionsSession) return;
    if (seriesPrefillContext && !seriesPrefillContext.viaShortcut) {
      loadSeriesKnownVolumeEditions(seriesPrefillContext.knownVolume);
      return;
    }
    setEditionsSession((prev) =>
      prev ? { ...prev, loading: true, notice: null, degraded: false } : prev,
    );
    loadWorkEditions(editionsSession.work, editionsSession.lang);
  }

  function handleConfirmSelectedEdition(edition: ExternalEdition) {
    if (!editionsSession) return;
    const isFromScanner = Boolean(isbnContext?.fromScanner);
    const effectiveIsbn = isbnContext?.keepInformedIsbn ? isbnContext.isbn : edition.isbn;
    const editionWithEffectiveIsbn: ExternalEdition = {
      ...edition,
      isbn: effectiveIsbn,
    };
    const candidate = workAndEditionToExternalBook(
      editionsSession.work,
      editionWithEffectiveIsbn,
      editionsSession.providersUsed,
    );
    void selectExternalCandidate(candidate, (resolvedCandidate) => {
      const finalCandidate: ExternalBookMetadata = {
        ...resolvedCandidate,
        isbn: effectiveIsbn,
      };
      const ownership: OwnershipStatus =
        isFromScanner || seriesPrefillContext ? 'no_acervo' : initialOwnership;
      const nextForm = externalBookToFormState(finalCandidate, ownership);
      if (isFromScanner) {
        nextForm.formats = ['fisico'];
      }
      if (seriesPrefillContext) {
        nextForm.seriesName = seriesPrefillContext.seriesName;
        nextForm.seriesVolume =
          seriesPrefillContext.seriesVolume !== null
            ? formatSeriesVolume(seriesPrefillContext.seriesVolume)
            : '';
      }
      startConfirmSession(
        {
          selectedExternal: finalCandidate,
          pendingCover: finalCandidate.coverUrl
            ? { kind: 'external', url: finalCandidate.coverUrl }
            : { kind: 'typographic' },
          manualPrefilledIsbn: false,
          fromScanner: isFromScanner,
          scannedDuplicate: isFromScanner ? (isbnContext?.existingBook ?? null) : null,
        },
        nextForm,
        {
          detectInBackground: !seriesPrefillContext,
          prefilledSeries: seriesPrefillContext ? null : (finalCandidate.series ?? null),
        },
      );
    });
  }

  function handleSearchWorkByTitleAndAuthor() {
    if (!editionsSession) return;
    const searchTerm = [editionsSession.work.title, editionsSession.work.authors[0] ?? '']
      .filter(Boolean)
      .join(' ')
      .trim();
    editionsRequestIdRef.current += 1;
    cancelExternalSelection();
    setFeedback(null);
    setIsbnContext((prev) => (prev ? { ...prev, viaShortcut: true } : prev));
    setSeriesPrefillContext((prev) => (prev ? { ...prev, viaShortcut: true } : prev));
    setEditionsSession(null);
    setQuery(searchTerm);
    setMode('search');
    if (searchTerm) {
      void executeSearch(searchTerm, lang, { preserveIsbnContext: true });
    }
  }

  function handleFocusSearchForTitleOrAuthor() {
    setQuery('');
    setSearchError(null);
    setSearchWarning(null);
    setHasSearched(false);
    setLastSearchedWasIsbn(false);
    requestAnimationFrame(() => {
      document.getElementById('external-search-input')?.focus();
    });
  }

  const isConfirmDirty =
    mode === 'confirm' &&
    (JSON.stringify(form) !== initialFormJsonRef.current || selectedShelfIds.length > 0);

  useEffect(() => {
    if (!isConfirmDirty || saving) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isConfirmDirty, saving]);

  function performBackFromConfirm() {
    cancelBackgroundSeriesDetection();
    setConfirmDiscard(false);
    setFeedback(null);
    if (editionsSession && selectedExternal) {
      setMode('editions');
      return;
    }
    setConfirmSession((prev) => ({
      ...prev,
      fromScanner: false,
      scannedDuplicate: null,
    }));
    setMode('search');
  }

  function handleBackFromConfirm() {
    if (saving) return;
    if (isConfirmDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    performBackFromConfirm();
  }

  function handleBackFromEditions() {
    editionsRequestIdRef.current += 1;
    cancelExternalSelection();
    setFeedback(null);
    if (!isbnContext?.viaShortcut) {
      setIsbnContext(null);
    }
    if (!seriesPrefillContext?.viaShortcut) {
      setSeriesPrefillContext(null);
    }
    setMode('search');
  }

  function handleNavigateAway(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!isConfirmDirty || saving) return;
    event.preventDefault();
    setConfirmDiscard(true);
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

  async function saveBook(options: { scanNext: boolean }) {
    setFeedback(null);
    setInvalidField(null);

    const parsed = parseBookFormState(form);
    if (!parsed.ok) {
      setInvalidField(parsed.field);
      setFeedback({ tone: 'error', message: parsed.message });
      const fieldId = getBookFormFieldId('add-book', parsed.field);
      requestAnimationFrame(() => {
        document.getElementById(fieldId)?.focus();
      });
      return;
    }

    const coverUrl = pendingCover.kind === 'external' ? pendingCover.url : null;
    const coverSource: CoverSource = coverUrl ? 'external' : 'typographic';

    const matchingKnownVolumes =
      parsed.data.seriesName &&
      detectedSeriesInfo &&
      normalizeSeriesName(parsed.data.seriesName) ===
        normalizeSeriesName(detectedSeriesInfo.seriesName)
        ? detectedSeriesInfo.knownVolumes
        : undefined;

    setSavingAction(options.scanNext ? 'save_and_scan' : 'save');
    const result = await createBook({
      ...parsed.data,
      shelfIds: selectedShelfIds,
      seriesKnownVolumes: matchingKnownVolumes,
      coverUrl,
      coverSource,
      externalRating: selectedExternal?.externalRating ?? prefilledExternalRating.rating,
      externalRatingsCount:
        selectedExternal?.externalRatingsCount ?? prefilledExternalRating.count,
      externalRatingSource:
        selectedExternal?.externalRatingSource ?? prefilledExternalRating.source,
    });

    if (!result.ok) {
      setSavingAction(null);
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    let savedBook = result.data;
    let coverUploadWarning: string | null = null;

    if (pendingCover.kind === 'upload') {
      const uploadResult = await uploadBookCover(
        savedBook.id,
        pendingCover.blob,
        pendingCover.filename,
      );
      if (uploadResult.ok) {
        savedBook = uploadResult.data;
      } else {
        coverUploadWarning = `Livro salvo, mas não foi possível enviar a capa: ${uploadResult.message}`;
      }
    }

    setSavingAction(null);

    if (options.scanNext) {
      const nextMessage =
        coverUploadWarning ??
        `"${savedBook.title}" adicionado à Biblioteca. Pronto para escanear o próximo.`;
      const nextTone: 'error' | 'success' = coverUploadWarning ? 'error' : 'success';
      setLibraryBooks((prev) => [savedBook, ...prev]);
      setSelectedShelfIds([]);
      setConfirmSession((prev) => ({
        ...INITIAL_CONFIRM_SESSION,
        sessionKey: prev.sessionKey + 1,
      }));
      setIsbnContext(null);
      setSeriesPrefillContext(null);
      setEditionsSession(null);
      setScanFallback(null);
      setConfirmDiscard(false);
      const resetForm = createEmptyBookFormState('no_acervo');
      setForm(resetForm);
      initialFormJsonRef.current = JSON.stringify(resetForm);
      setMode('search');
      setFeedback({ tone: nextTone, message: nextMessage });
      setScannerBanner({ tone: nextTone, message: nextMessage });
      setScannerOpen(true);
      return;
    }

    navigate(`/livros/${savedBook.id}`, {
      replace: true,
      state: {
        statusMessage: coverUploadWarning ?? 'Livro adicionado à Biblioteca.',
        statusTone: coverUploadWarning ? 'error' : 'success',
      },
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await saveBook({ scanNext: false });
  }

  function handleSelectPendingExternalCover(url: string): boolean {
    setConfirmSession((prev) => ({
      ...prev,
      pendingCover: { kind: 'external', url },
    }));
    return true;
  }

  function handleSelectPendingUploadedCover(compressed: CompressedCoverResult): boolean {
    const previewUrl = URL.createObjectURL(compressed.blob);
    setConfirmSession((prev) => ({
      ...prev,
      pendingCover: {
        kind: 'upload',
        blob: compressed.blob,
        filename: compressed.filename,
        previewUrl,
      },
    }));
    return true;
  }

  function handleSelectPendingTypographicCover(): boolean {
    setConfirmSession((prev) => ({
      ...prev,
      pendingCover: { kind: 'typographic' },
    }));
    return true;
  }

  const effectiveCoverUrl =
    pendingCover.kind === 'external'
      ? pendingCover.url
      : pendingCover.kind === 'upload'
        ? pendingCover.previewUrl
        : null;
  const effectiveCoverSource: CoverSource =
    pendingCover.kind === 'external'
      ? 'external'
      : pendingCover.kind === 'upload'
        ? 'upload'
        : 'typographic';
  const coverTitle = form.title || selectedExternal?.title || '';
  const filledFormAuthors = form.authors.filter(Boolean);
  const coverAuthors =
    filledFormAuthors.length > 0 ? filledFormAuthors : selectedExternal?.authors ?? [];

  const hasEditionsBack = Boolean(editionsSession && selectedExternal);

  return (
    <div className="space-y-6 max-w-[760px]">
      {mode !== 'editions' && (
        <header className="space-y-2">
          {mode === 'confirm' ? (
            <button
              type="button"
              onClick={handleBackFromConfirm}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4" />
              <span>{hasEditionsBack ? 'Voltar para Edições' : 'Voltar para busca'}</span>
            </button>
          ) : (
            <Link
              to="/biblioteca"
              onClick={handleNavigateAway}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4" />
              <span>Voltar para Biblioteca</span>
            </Link>
          )}

          <div>
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
              {mode === 'search'
                ? 'Adicionar Livro'
                : selectedExternal
                  ? 'Confirmar Livro'
                  : 'Cadastro manual'}
            </h1>
            <p className="text-[14px] text-[var(--muted)] mt-1">
              {mode === 'search'
                ? 'Busque por título, Autor ou ISBN nas bases externas ou cadastre manualmente.'
                : selectedExternal
                  ? 'Revise os dados pré-preenchidos, ajuste posse, Formatos ou Gêneros e salve.'
                  : 'Informe ao menos o título e um Autor. Todos os demais campos são opcionais.'}
            </p>
          </div>
        </header>
      )}

      {feedback && (
        <StatusBanner id={feedbackId} tone={feedback.tone} message={feedback.message} />
      )}

      {mode === 'editions' && editionsSession ? (
        <EditionSelector
          work={editionsSession.work}
          editions={editionsSession.editions}
          lang={editionsSession.lang}
          onChangeLang={(nextLang) =>
            setEditionsSession((prev) => (prev ? { ...prev, lang: nextLang } : prev))
          }
          selectedEditionId={editionsSession.selectedEditionId}
          onSelectedEditionIdChange={(editionId) =>
            setEditionsSession((prev) => (prev ? { ...prev, selectedEditionId: editionId } : prev))
          }
          onConfirm={handleConfirmSelectedEdition}
          onBack={handleBackFromEditions}
          loading={editionsSession.loading}
          busy={selectingExternalKey !== null}
          matchIsbn={
            isbnContext?.isbn ?? seriesPrefillContext?.knownVolume.isbn ?? null
          }
          effectiveIsbnOverride={isbnContext?.keepInformedIsbn ? isbnContext.isbn : null}
          headerAction={
            isbnContext?.fromScanner ? (
              <button
                type="button"
                onClick={handleOpenScanner}
                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
              >
                <ScanBarcode aria-hidden="true" className="w-4 h-4" />
                <span>Escanear outro código</span>
              </button>
            ) : undefined
          }
          topBanner={
            isbnContext?.existingBook ? (
              <ScannedDuplicateAlert book={isbnContext.existingBook} />
            ) : undefined
          }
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
                  checked={isbnContext.keepInformedIsbn}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsbnContext((prev) =>
                      prev ? { ...prev, keepInformedIsbn: checked } : prev,
                    );
                  }}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-[13px] font-semibold text-[var(--ink)] tabular-nums">
                    Manter o ISBN informado ({isbnContext.isbn})
                  </span>
                  <span className="block text-[12px] text-[var(--muted)]">
                    Preserva este ISBN mesmo se você escolher outra Edição. Desmarque para adotar o
                    ISBN da Edição selecionada.
                  </span>
                </span>
              </label>
            ) : undefined
          }
          footer={
            isbnContext || seriesPrefillContext
              ? (() => {
                  const emphasize =
                    seriesPrefillContext?.source === 'fallback' ||
                    editionsSession.degraded ||
                    shouldEmphasizeTitleAuthorShortcut(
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
                          ? 'Poucos dados encontrados para este volume? Você pode buscar a Obra principal por título e Autor.'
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
      ) : mode === 'search' ? (
        <div className="space-y-5">
          {!isOnline && (
            <StatusBanner
              id="add-book-offline-banner"
              tone="info"
              message="Você está sem conexão. A busca externa e a consulta de ISBN precisam de internet, mas o cadastro manual (e a leitura do ISBN pela câmera) continuam disponíveis."
            />
          )}
          {/* Barra de busca + alternador de idioma + cadastro manual */}
          <section
            aria-label="Busca externa de Livros"
            className="soft-card rounded-[22px] p-4 sm:p-6 space-y-4"
          >
            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  aria-hidden="true"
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
                disabled={searching || !isOnline}
                aria-describedby={!isOnline ? 'add-book-offline-banner' : undefined}
                className={[
                  'inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[14px] shrink-0 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed',
                  isOnline
                    ? 'soft-btn-primary'
                    : 'rounded-xl font-semibold bg-[var(--soft)] text-[var(--accent-dark)]',
                ].join(' ')}
              >
                <Search aria-hidden="true" className="w-4 h-4" strokeWidth={2.2} />
                <span>{searching ? 'Buscando...' : 'Buscar'}</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <SearchLanguageToggle
                value={lang}
                onChange={handleChangeLang}
                ariaLabel="Idioma da busca"
              />

              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={handleOpenScanner}
                  className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
                >
                  <ScanBarcode aria-hidden="true" className="w-4 h-4" />
                  <span>Escanear código de barras</span>
                </button>

                <button
                  type="button"
                  onClick={() => openManualForm()}
                  className={[
                    'inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer',
                    !isOnline
                      ? 'soft-btn-primary px-3.5 py-2 md:py-1.5'
                      : 'px-2 md:px-0 text-[var(--accent-dark)] hover:underline',
                  ].join(' ')}
                >
                  <PenLine aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Cadastrar manualmente</span>
                </button>
              </div>
            </div>
          </section>

          {scanFallback && (
            <ScanFallbackCard
              fallback={scanFallback}
              onRegisterManually={() =>
                openManualFormFromScan(scanFallback.isbn, scanFallback.existingBook)
              }
              onScanAnother={handleOpenScanner}
            />
          )}

          {isbnContext?.viaShortcut && (
            <div className="rounded-2xl bg-[var(--soft)]/60 border border-[var(--border)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] text-[var(--ink-2)] tabular-nums">
                Buscando outra Obra para o ISBN <strong>{isbnContext.isbn}</strong>{' '}
                ({isbnContext.keepInformedIsbn ? 'ISBN preservado' : 'usando ISBN da nova Edição'}).
              </p>
              <button
                type="button"
                onClick={() => setIsbnContext(null)}
                className="text-[12px] font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
              >
                Descartar vínculo
              </button>
            </div>
          )}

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
                  className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
                >
                  <PenLine aria-hidden="true" className="w-4 h-4" />
                  <span>Cadastrar manualmente</span>
                </button>
              </div>
            </section>
          )}

          {!searching && searchWarning && (
            <StatusBanner tone="info" message={searchWarning} />
          )}

          {!searching && !searchError && hasSearched && results.length === 0 && (
            <section className="soft-card rounded-[22px] p-6 sm:p-7 text-center space-y-3">
              <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
                Nenhum resultado encontrado
              </h2>
              <p className="text-[14px] text-[var(--muted)] max-w-[46ch] mx-auto">
                Não encontramos correspondências nas bases para &ldquo;{lastSearchedQuery}&rdquo;
                {lang === 'pt'
                  ? ' em português. Você pode tentar em Todos os idiomas ou cadastrar manualmente.'
                  : '. Você pode cadastrar este Livro manualmente agora mesmo.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {lastSearchedWasIsbn ? (
                  <button
                    type="button"
                    onClick={handleFocusSearchForTitleOrAuthor}
                    className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
                  >
                    Buscar por título ou Autor
                  </button>
                ) : (
                  lang === 'pt' && (
                    <button
                      type="button"
                      onClick={() => handleChangeLang('all')}
                      className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
                    >
                      Tentar em Todos os idiomas
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => openManualForm(lastSearchedQuery)}
                  className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
                >
                  <PenLine aria-hidden="true" className="w-4 h-4" />
                  <span>Cadastrar manualmente</span>
                </button>
              </div>
            </section>
          )}

          {!searching && !searchError && results.length > 0 && (
            <section aria-label="Resultados encontrados" className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="[font-family:var(--body)] text-[13px] font-medium text-[var(--muted)]">
                  {results.length === 1
                    ? '1 resultado encontrado'
                    : `${results.length} resultados encontrados`}
                </h2>
              </div>

              <ul aria-label="Resultados da busca externa" className="space-y-3">
                {results.map((entry) => {
                  const candidateKey = `${entry.work.provider}:${entry.work.workId}`;
                  const existing = findExistingLibraryBook(
                    {
                      title: entry.work.title,
                      authors: entry.work.authors,
                      isbn: entry.recommendedEdition.isbn,
                    },
                    libraryBooks,
                  );
                  return (
                    <li key={candidateKey}>
                      <ExternalWorkResultCard
                        work={entry.work}
                        recommendedEdition={entry.recommendedEdition}
                        badge={
                          existing ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--accent-tint)] text-[var(--accent-dark)] border border-[var(--accent)]/25">
                                <BookCheck aria-hidden="true" className="w-3.5 h-3.5" />
                                <span>Já na Biblioteca</span>
                              </span>
                              <span
                                className={[
                                  'px-2.5 py-0.5 rounded-full text-[12px] font-semibold border',
                                  OWNERSHIP_PILL_STYLE[existing.ownershipStatus],
                                ].join(' ')}
                              >
                                {OWNERSHIP_STATUS_LABELS[existing.ownershipStatus]}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)]">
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
                                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors"
                              >
                                <ExternalLink aria-hidden="true" className="w-3.5 h-3.5" />
                                <span>Abrir na Biblioteca</span>
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleOpenWorkEditions(entry)}
                                className="min-h-[44px] md:min-h-0 px-3 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                              >
                                Escolher mesmo assim
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenWorkEditions(entry)}
                              className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 md:py-1.5 text-[13px] cursor-pointer"
                            >
                              <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.4} />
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
          {confirmDiscard && (
            <div
              role="alert"
              className="rounded-2xl bg-[var(--accent-tint)] border border-[var(--border-danger)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <p className="text-[13px] font-medium text-[var(--ink-2)]">
                Descartar os dados preenchidos deste Livro?
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                >
                  Continuar editando
                </button>
                <button
                  type="button"
                  onClick={performBackFromConfirm}
                  className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}

          {scannedDuplicate && <ScannedDuplicateAlert book={scannedDuplicate} />}
          {seriesWarning && <StatusBanner tone="info" message={seriesWarning} />}

          <div className="flex items-start gap-4 pb-5 border-b border-[var(--border)]">
            <div className="w-[68px] sm:w-[78px] shrink-0">
              <BookCover
                title={coverTitle || 'Novo Livro'}
                authors={coverAuthors}
                coverUrl={effectiveCoverUrl}
                coverSource={effectiveCoverSource}
                compact
              />
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              {selectedExternal ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)]">
                    Dados preenchidos das bases externas
                  </span>
                  {selectedExternal.externalRating !== null && (
                    <ExternalRatingBadge
                      rating={selectedExternal.externalRating}
                      count={selectedExternal.externalRatingsCount}
                      source={selectedExternal.externalRatingSource}
                      showSource
                      prefix="Média externa"
                    />
                  )}
                </div>
              ) : (
                <p className="text-[13px] font-semibold text-[var(--ink)]">Capa do Livro</p>
              )}
              <p className="text-[12px] text-[var(--muted)]">
                {pendingCover.kind === 'upload'
                  ? 'Foto personalizada pronta para envio ao salvar o Livro.'
                  : pendingCover.kind === 'external'
                    ? 'Capa externa selecionada. Você pode trocar a qualquer momento.'
                    : 'Usando capa tipográfica de fallback. Você pode escolher uma capa externa ou enviar uma foto.'}
              </p>
              <button
                type="button"
                disabled={saving}
                onClick={() => setChangeCoverOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer disabled:opacity-60"
              >
                <ImageIcon aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Trocar capa</span>
              </button>
            </div>
          </div>

          <BookMetadataFields
            key={formSessionKey}
            value={form}
            onChange={setForm}
            collapsibleDetails={true}
            defaultDetailsOpen={manualPrefilledIsbn}
            idPrefix="add-book"
            seriesSuggestions={seriesList.map((item) => item.name)}
            seriesSuggested={seriesSuggested}
            seriesDetecting={seriesDetecting}
            onSeriesManualEdit={() => {
              seriesManuallyEditedRef.current = true;
              setSeriesSuggested(false);
            }}
            invalidField={invalidField}
            errorId={feedback?.tone === 'error' ? feedbackId : undefined}
            onClearInvalidField={(field) => {
              if (invalidField === field) setInvalidField(null);
            }}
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
              onClick={handleBackFromConfirm}
              disabled={saving}
              className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>

            {fromScanner && (
              <button
                type="button"
                onClick={() => void saveBook({ scanNext: true })}
                disabled={saving}
                className="inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer disabled:opacity-60"
              >
                <ScanBarcode aria-hidden="true" className="w-4 h-4" />
                <span>
                  {savingAction === 'save_and_scan'
                    ? 'Salvando...'
                    : 'Salvar e escanear próximo'}
                </span>
              </button>
            )}

            <button
              type="submit"
              disabled={saving}
              className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[14px] cursor-pointer"
            >
              <Check aria-hidden="true" className="w-4 h-4" strokeWidth={2.5} />
              <span>{savingAction === 'save' ? 'Salvando...' : 'Salvar Livro'}</span>
            </button>
          </div>
        </form>
      )}

      <Suspense fallback={null}>
        {scannerOpen && (
          <BarcodeScannerModal
            open={scannerOpen}
            busyIsbn={busyScannedIsbn}
            statusBanner={scannerBanner}
            onDetected={(code) => void handleBarcodeDetected(code)}
            onClose={() => {
              setScannerOpen(false);
              setScannerBanner(null);
              setBusyScannedIsbn(null);
            }}
            onFallbackManual={() => {
              setScannerOpen(false);
              setScannerBanner(null);
              setBusyScannedIsbn(null);
              openManualForm('');
            }}
          />
        )}

        {changeCoverOpen && (
          <ChangeCoverModal
            bookTitle={coverTitle}
            bookAuthors={coverAuthors}
            currentCoverUrl={effectiveCoverUrl}
            currentCoverSource={effectiveCoverSource}
            initialQuery={[coverTitle, coverAuthors[0] ?? ''].filter(Boolean).join(' ')}
            busy={saving}
            onSelectExternalCover={handleSelectPendingExternalCover}
            onSelectUploadedCover={handleSelectPendingUploadedCover}
            onSelectTypographicCover={handleSelectPendingTypographicCover}
            onClose={() => setChangeCoverOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}
