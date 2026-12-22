import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Gauge,
  Heart,
  Image as ImageIcon,
  LibraryBig,
  MoreHorizontal,
  PenLine,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  BOOK_FORMAT_LABELS,
  OWNERSHIP_STATUSES,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUSES,
  READING_STATUS_LABELS,
  canFavoriteReadingStatus,
  canRateReadingStatus,
  formatHalfStars,
  getLocalTodayIsoDate,
  hasEvaluationOrFavorite,
  type AbandonmentReason,
  type Book,
  type OwnershipStatus,
  type ReadingStatus,
  type UpdateBookInput,
} from '@shared/books';
import {
  formatSeriesVolume,
  type DetectSeriesResponse,
  type DetectedKnownVolume,
  type Series,
} from '@shared/series';
import type { Shelf } from '@shared/shelves';
import { formatIsoDateToBr } from '../lib/date-br';
import { BookCover } from '../components/BookCover';
import { Dialog } from '../components/Dialog';
import {
  BookMetadataFields,
  bookToFormState,
  getBookFormFieldId,
  parseBookFormState,
  type BookFormErrorField,
  type BookFormState,
} from '../components/BookMetadataFields';
import { BookNotesTab } from '../components/BookNotesTab';
import { ExternalRatingBadge } from '../components/ExternalBookResultCard';
import {
  BookEvaluationCard,
  ReadingProgressCard,
} from '../components/ReadingSummaryCards';
import { ShelfSelector } from '../components/ShelfSelector';

const ChangeCoverModal = lazy(() =>
  import('../components/ChangeCoverModal').then((m) => ({ default: m.ChangeCoverModal })),
);
const EnrichBookModal = lazy(() =>
  import('../components/EnrichBookModal').then((m) => ({ default: m.EnrichBookModal })),
);
const DeleteNoteModal = lazy(() =>
  import('../components/NoteModals').then((m) => ({ default: m.DeleteNoteModal })),
);
const NoteFormModal = lazy(() =>
  import('../components/NoteModals').then((m) => ({ default: m.NoteFormModal })),
);
const AbandonmentModal = lazy(() =>
  import('../components/ReadingTransitionModals').then((m) => ({ default: m.AbandonmentModal })),
);
const ClosureModal = lazy(() =>
  import('../components/ReadingTransitionModals').then((m) => ({ default: m.ClosureModal })),
);
const ConfirmResetModal = lazy(() =>
  import('../components/ReadingTransitionModals').then((m) => ({ default: m.ConfirmResetModal })),
);
const ProgressModal = lazy(() =>
  import('../components/ReadingTransitionModals').then((m) => ({ default: m.ProgressModal })),
);
const IdentifySeriesModal = lazy(() =>
  import('../components/SeriesModals').then((m) => ({ default: m.IdentifySeriesModal })),
);
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { Toast } from '../components/Toast';
import { useBookNotes } from '../hooks/useBookNotes';
import { useMenuButton } from '../hooks/useMenuButton';
import { useRovingTabs } from '../hooks/useRovingTabs';
import type { ApiResult } from '../lib/api';
import { FORMAT_ICONS, OWNERSHIP_PILL_STYLE } from '../lib/book-ui';
import { deleteBook, fetchBootstrap, updateBook } from '../lib/books-api';
import type { CompressedCoverResult } from '../lib/cover-compression';
import { deleteBookCover, uploadBookCover } from '../lib/covers-api';
import { isBookReturnPath } from '../lib/library-context';
import { detectSeries } from '../lib/series-api';
import { insertShelfSorted } from '../lib/shelf-ui';
import { createShelf } from '../lib/shelves-api';
import { useSync } from '../context/SyncContext';

type DetailTab = 'resumo' | 'anotacoes' | 'detalhes';
const DETAIL_TAB_KEYS: readonly DetailTab[] = ['resumo', 'anotacoes', 'detalhes'];
type ActiveModal =
  | 'progress'
  | 'closure'
  | 'abandonment'
  | 'confirm-reset'
  | 'enrich'
  | 'change-cover'
  | 'identify-series'
  | null;

interface BookDetailLocationState {
  statusMessage?: string;
  statusTone?: StatusBannerProps['tone'];
  returnTo?: string;
}

export function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { snapshot } = useSync();
  const cachedBook = id ? (snapshot?.books.find((item) => item.id === id) ?? null) : null;
  const cachedSeriesName =
    cachedBook?.seriesId
      ? (snapshot?.series.find((item) => item.id === cachedBook.seriesId)?.name ?? '')
      : '';
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as BookDetailLocationState | null;

  const [book, setBook] = useState<Book | null>(cachedBook);
  const [shelves, setShelves] = useState<Shelf[]>(() => snapshot?.shelves ?? []);
  const [seriesList, setSeriesList] = useState<Series[]>(() => snapshot?.series ?? []);
  const [bookShelfIds, setBookShelfIds] = useState<string[]>(() =>
    cachedBook && snapshot
      ? snapshot.bookShelves
          .filter((link) => link.bookId === cachedBook.id)
          .map((link) => link.shelfId)
      : [],
  );
  const [identifyingSeries, setIdentifyingSeries] = useState(false);
  const [identifiedSeries, setIdentifiedSeries] = useState<DetectSeriesResponse | null>(null);
  const [identifySeriesError, setIdentifySeriesError] = useState<string | null>(null);
  const [form, setForm] = useState<BookFormState | null>(() =>
    cachedBook ? bookToFormState(cachedBook, cachedSeriesName) : null,
  );
  const [impressionDraft, setImpressionDraft] = useState(() => cachedBook?.impressionText ?? '');
  const [savingImpression, setSavingImpression] = useState(false);
  const impressionDraftRef = useRef(impressionDraft);
  impressionDraftRef.current = impressionDraft;
  const impressionSaveTimerRef = useRef<number | null>(null);
  const bookRef = useRef<Book | null>(book);
  bookRef.current = book;
  const [activeTab, setActiveTab] = useState<DetailTab>('resumo');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [rereadDateSuggestion, setRereadDateSuggestion] = useState(false);

  const [loading, setLoading] = useState(() => !cachedBook);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [updatingBook, setUpdatingBook] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmDiscardDetails, setConfirmDiscardDetails] = useState(false);
  const [undoReadingStatus, setUndoReadingStatus] = useState<{
    previousPatch: UpdateBookInput;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(
    locationState?.statusMessage
      ? { tone: locationState.statusTone ?? 'success', message: locationState.statusMessage }
      : null,
  );
  const [invalidField, setInvalidField] = useState<BookFormErrorField | null>(null);
  const feedbackId = 'book-detail-feedback';

  const menu = useMenuButton();
  const { setTabRef, handleKeyDown: handleTablistKeyDown } = useRovingTabs({
    keys: DETAIL_TAB_KEYS,
    activeKey: activeTab,
    onSelect: setActiveTab,
  });

  const handleNoteCreated = useCallback(() => {
    setActiveTab('anotacoes');
  }, []);

  const bookNotes = useBookNotes({
    bookId: book?.id ?? null,
    onFeedback: setFeedback,
    onNoteCreated: handleNoteCreated,
  });
  const { loadNotes } = bookNotes;

  const evaluationSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) {
        setNotFoundError('Livro não encontrado.');
        setLoading(false);
        return;
      }
      if (!cachedBook) {
        setLoading(true);
      }
      setNotFoundError(null);
      const result = await fetchBootstrap();
      if (!active) return;
      if (!result.ok) {
        setNotFoundError(result.message);
        setLoading(false);
        return;
      }
      const found = result.data.books.find((item) => item.id === id);
      if (!found) {
        setNotFoundError('Livro não encontrado.');
      } else {
        setBook(found);
        loadNotes(result.data.notes.filter((note) => note.bookId === found.id));
        setShelves(result.data.shelves);
        setSeriesList(result.data.series);
        setBookShelfIds(
          result.data.bookShelves
            .filter((link) => link.bookId === found.id)
            .map((link) => link.shelfId),
        );
        const linkedSeriesName =
          found.seriesId
            ? (result.data.series.find((item) => item.id === found.seriesId)?.name ?? '')
            : '';
        setForm(bookToFormState(found, linkedSeriesName));
        setImpressionDraft(found.impressionText ?? '');
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, loadNotes]);

  function applyUpdatedBook(updated: Book) {
    setBook(updated);
    setImpressionDraft(updated.impressionText ?? '');
    setForm((prev) =>
      prev
        ? {
            ...prev,
            ownershipStatus: updated.ownershipStatus,
            readingStatus: updated.readingStatus,
          }
        : bookToFormState(updated),
    );
  }

  async function patchCurrentBook(
    patch: UpdateBookInput,
    successMessage?: string,
  ): Promise<Book | null> {
    if (!book) return null;
    setUpdatingBook(true);
    setFeedback(null);
    const result = await updateBook(book.id, patch);
    setUpdatingBook(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return null;
    }

    applyUpdatedBook(result.data);
    if (successMessage) {
      setFeedback({ tone: 'success', message: successMessage });
    }
    return result.data;
  }

  async function handleOwnershipChange(next: OwnershipStatus) {
    if (!book || next === book.ownershipStatus) return;
    await patchCurrentBook(
      { ownershipStatus: next },
      `Situação de posse atualizada para ${OWNERSHIP_STATUS_LABELS[next]}.`,
    );
  }

  async function handleReadingStatusChange(next: ReadingStatus) {
    if (!book || next === book.readingStatus) return;

    const prev = book.readingStatus;
    const today = getLocalTodayIsoDate();

    // Qualquer -> Não iniciado: pede confirmação se houver Avaliação ou Favorito
    if (next === 'nao_iniciado' && hasEvaluationOrFavorite(book)) {
      setActiveModal('confirm-reset');
      return;
    }

    setRereadDateSuggestion(false);
    setUndoReadingStatus(null);

    const previousSnapshotPatch: UpdateBookInput = {
      readingStatus: book.readingStatus,
      progressPercent: book.progressPercent,
      currentPage: book.currentPage,
      finishedAt: book.finishedAt,
      startedAt: book.startedAt,
      abandonmentReason: book.abandonmentReason,
      abandonmentNote: book.abandonmentNote,
    };

    if (next === 'lido') {
      const patch: UpdateBookInput = {
        readingStatus: 'lido',
        ...(book.finishedAt === null ? { finishedAt: today } : {}),
      };
      const updated = await patchCurrentBook(
        patch,
        'Mais um Livro concluído — leitura marcada como Lido.',
      );
      if (updated) {
        setUndoReadingStatus({ previousPatch: previousSnapshotPatch });
        setActiveModal('closure');
      }
      return;
    }

    if (next === 'abandonado') {
      const updated = await patchCurrentBook(
        { readingStatus: 'abandonado' },
        'Livro marcado como Abandonado com Progresso de leitura preservado.',
      );
      if (updated) {
        setUndoReadingStatus({ previousPatch: previousSnapshotPatch });
        setActiveModal('abandonment');
      }
      return;
    }

    if (next === 'lendo') {
      const patch: UpdateBookInput = {
        readingStatus: 'lendo',
        ...(book.startedAt === null ? { startedAt: today } : {}),
      };
      let message = 'Estado de leitura atualizado para Lendo.';
      if (prev === 'lido') {
        message = 'Releitura iniciada: progresso zerado, Avaliação e Favorito mantidos.';
      } else if (prev === 'abandonado') {
        message = 'Leitura retomada: progresso preservado e Motivo de abandono limpo.';
      }
      const updated = await patchCurrentBook(patch, message);
      if (updated && prev === 'lido' && updated.startedAt !== today) {
        setRereadDateSuggestion(true);
      }
      return;
    }

    await patchCurrentBook(
      { readingStatus: next },
      `Estado de leitura atualizado para ${READING_STATUS_LABELS[next]}.`,
    );
  }

  async function handleConfirmResetToNotStarted() {
    const updated = await patchCurrentBook(
      { readingStatus: 'nao_iniciado' },
      'Livro voltou para Não iniciado. Avaliação, Favorito e progresso foram limpos.',
    );
    if (updated) {
      setRereadDateSuggestion(false);
      setActiveModal(null);
    }
  }

  async function handleToggleFavorite() {
    if (!book || !canFavoriteReadingStatus(book.readingStatus)) return;
    const next = !book.isFavorite;
    await patchCurrentBook(
      { isFavorite: next },
      next ? 'Livro marcado como Favorito.' : 'Livro removido dos Favoritos.',
    );
  }

  async function handleSaveProgress(patch: {
    currentPage?: number;
    progressPercent?: number;
  }) {
    const updated = await patchCurrentBook(
      patch,
      'Progresso de leitura atualizado.',
    );
    if (updated) {
      setActiveModal(null);
    }
  }

  async function handleMarkAsReadFromProgress() {
    if (!book) return;
    setActiveModal(null);
    await handleReadingStatusChange('lido');
  }

  async function handleSaveClosure(patch: {
    ratingHalfStars: number | null;
    isFavorite: boolean;
    impressionText: string | null;
    finishedAt: string | null;
  }) {
    const updated = await patchCurrentBook(patch, 'Fechamento da leitura salvo.');
    if (updated) {
      setActiveModal(null);
    }
  }

  async function handleSaveAbandonment(patch: {
    abandonmentReason: AbandonmentReason | null;
    abandonmentNote: string | null;
    ratingHalfStars: number | null;
  }) {
    const updated = await patchCurrentBook(patch, 'Motivo de abandono salvo.');
    if (updated) {
      setActiveModal(null);
    }
  }

  async function handleRatingChange(next: number | null) {
    if (!book || !canRateReadingStatus(book.readingStatus)) return;
    await patchCurrentBook(
      { ratingHalfStars: next },
      next === null
        ? 'Pontuação em estrelas removida.'
        : `Avaliação atualizada para ${formatHalfStars(next)} estrelas.`,
    );
  }

  function clearImpressionTimer() {
    if (impressionSaveTimerRef.current !== null) {
      window.clearTimeout(impressionSaveTimerRef.current);
      impressionSaveTimerRef.current = null;
    }
  }

  const isImpressionDirty =
    book !== null &&
    canRateReadingStatus(book.readingStatus) &&
    (impressionDraft.trim() || null) !== (book.impressionText ?? null);
  const isImpressionDirtyRef = useRef(isImpressionDirty);
  isImpressionDirtyRef.current = isImpressionDirty;

  const linkedSeriesNameForDirty =
    book?.seriesId
      ? (seriesList.find((item) => item.id === book.seriesId)?.name ?? '')
      : '';
  const isDetailsDirty =
    book !== null &&
    form !== null &&
    JSON.stringify(form) !== JSON.stringify(bookToFormState(book, linkedSeriesNameForDirty));
  const isDetailsDirtyRef = useRef(isDetailsDirty);
  isDetailsDirtyRef.current = isDetailsDirty;

  useEffect(() => {
    if (!isImpressionDirty && !isDetailsDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isImpressionDirty, isDetailsDirty]);

  const commitImpressionSave = useCallback(
    async (options: { showToast?: boolean; explicitValue?: string | null } = {}) => {
      clearImpressionTimer();
      const currentBook = bookRef.current;
      if (!currentBook || !canRateReadingStatus(currentBook.readingStatus)) return;
      const draftValue = options.explicitValue !== undefined ? options.explicitValue : impressionDraftRef.current;
      const normalized = draftValue ? (draftValue.trim() ? draftValue.trim() : null) : null;
      if (normalized === (currentBook.impressionText ?? null)) return;

      setSavingImpression(true);
      const result = await updateBook(currentBook.id, { impressionText: normalized });
      setSavingImpression(false);

      if (!result.ok) {
        setFeedback({ tone: 'error', message: result.message });
        return;
      }

      setBook(result.data);
      const currentDraftNorm = impressionDraftRef.current.trim() || null;
      if (currentDraftNorm === normalized || options.explicitValue !== undefined) {
        setImpressionDraft(result.data.impressionText ?? '');
      }
      if (options.showToast) {
        setFeedback({
          tone: 'success',
          message: normalized ? 'Impressão geral salva.' : 'Impressão geral removida.',
        });
      }
    },
    [],
  );

  const commitImpressionSaveRef = useRef(commitImpressionSave);
  commitImpressionSaveRef.current = commitImpressionSave;

  useEffect(() => {
    return () => {
      if (impressionSaveTimerRef.current !== null) {
        window.clearTimeout(impressionSaveTimerRef.current);
        impressionSaveTimerRef.current = null;
      }
      if (isImpressionDirtyRef.current) {
        void commitImpressionSaveRef.current({ showToast: false });
      }
    };
  }, []);

  useEffect(() => {
    if (!snapshot || !id) return;
    const syncedBook = snapshot.books.find((item) => item.id === id);
    if (!syncedBook) return;
    setBook(syncedBook);
    setShelves(snapshot.shelves);
    setSeriesList(snapshot.series);
    setBookShelfIds(
      snapshot.bookShelves
        .filter((link) => link.bookId === syncedBook.id)
        .map((link) => link.shelfId),
    );
    loadNotes(snapshot.notes.filter((note) => note.bookId === syncedBook.id));
    if (!isImpressionDirtyRef.current) {
      setImpressionDraft(syncedBook.impressionText ?? '');
    }
    if (!isDetailsDirtyRef.current) {
      const syncedSeriesName = syncedBook.seriesId
        ? (snapshot.series.find((item) => item.id === syncedBook.seriesId)?.name ?? '')
        : '';
      setForm(bookToFormState(syncedBook, syncedSeriesName));
    }
  }, [snapshot, id, loadNotes]);

  useEffect(() => {
    if (!isImpressionDirty || savingImpression || updatingBook) return;
    impressionSaveTimerRef.current = window.setTimeout(() => {
      impressionSaveTimerRef.current = null;
      void commitImpressionSave({ showToast: false });
    }, 900);
    return () => {
      clearImpressionTimer();
    };
  }, [impressionDraft, isImpressionDirty, savingImpression, updatingBook, commitImpressionSave]);

  async function handleSaveImpression() {
    await commitImpressionSave({ showToast: true });
  }

  async function handleDateChange(field: 'startedAt' | 'finishedAt', value: string | null) {
    const label = field === 'startedAt' ? 'Data de início' : 'Data de término';
    const updated = await patchCurrentBook(
      { [field]: value },
      value ? `${label} atualizada.` : `${label} removida.`,
    );
    if (updated && field === 'startedAt') {
      setRereadDateSuggestion(false);
    }
  }

  function handleQuickEvaluate() {
    setActiveTab('resumo');
    requestAnimationFrame(() => {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      evaluationSectionRef.current?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    });
  }

  async function handleToggleShelf(shelfId: string) {
    if (!book) return;
    const alreadyLinked = bookShelfIds.includes(shelfId);
    const nextShelfIds = alreadyLinked
      ? bookShelfIds.filter((item) => item !== shelfId)
      : [...bookShelfIds, shelfId];

    const updated = await patchCurrentBook(
      { shelfIds: nextShelfIds },
      alreadyLinked
        ? 'Livro removido da Prateleira.'
        : 'Livro adicionado à Prateleira.',
    );
    if (updated) {
      setBookShelfIds(nextShelfIds);
    }
  }

  async function handleCreateAndLinkShelf(name: string) {
    if (!book) return { ok: false, error: 'Livro não encontrado.' };
    const created = await createShelf({ name });
    if (!created.ok) {
      return { ok: false, error: created.message };
    }
    const newShelf = created.data;
    setShelves((prev) => insertShelfSorted(prev, newShelf));
    const nextShelfIds = [...bookShelfIds, newShelf.id];
    const updated = await patchCurrentBook(
      { shelfIds: nextShelfIds },
      `Prateleira "${newShelf.name}" criada e vinculada ao Livro.`,
    );
    if (updated) {
      setBookShelfIds(nextShelfIds);
    }
    return { ok: true };
  }

  async function handleApplyEnrichment(patch: UpdateBookInput): Promise<boolean> {
    const updated = await patchCurrentBook(patch, 'Dados externos aplicados ao Livro.');
    if (!updated) return false;
    setForm(bookToFormState(updated));
    return true;
  }

  async function runCoverMutation(
    request: (bookId: string) => Promise<ApiResult<Book>>,
    successMessage: string,
  ): Promise<boolean> {
    if (!book) return false;
    setUpdatingBook(true);
    setFeedback(null);
    const result = await request(book.id);
    setUpdatingBook(false);
    if (!result.ok) {
      throw new Error(result.message);
    }
    applyUpdatedBook(result.data);
    setFeedback({ tone: 'success', message: successMessage });
    return true;
  }

  async function handleSelectExternalCover(coverUrl: string): Promise<boolean> {
    return runCoverMutation(
      (bookId) => updateBook(bookId, { coverUrl, coverSource: 'external' }),
      'Capa do Livro atualizada.',
    );
  }

  async function handleSelectUploadedCover(
    compressed: CompressedCoverResult,
  ): Promise<boolean> {
    return runCoverMutation(
      (bookId) => uploadBookCover(bookId, compressed.blob, compressed.filename),
      'Capa personalizada enviada com sucesso.',
    );
  }

  async function handleSelectTypographicCover(): Promise<boolean> {
    return runCoverMutation(
      (bookId) => deleteBookCover(bookId),
      'Capa redefinida para capa tipográfica.',
    );
  }

  async function syncBookAndSeriesState(
    updatedBook: Book,
    fallbackSeriesName = '',
  ): Promise<string> {
    setBook(updatedBook);
    const refreshed = await fetchBootstrap();
    const nextSeriesList = refreshed.ok ? refreshed.data.series : seriesList;
    if (refreshed.ok) {
      setSeriesList(nextSeriesList);
    }
    const nextSeriesName = updatedBook.seriesId
      ? (nextSeriesList.find((item) => item.id === updatedBook.seriesId)?.name ??
        fallbackSeriesName)
      : '';
    setForm(bookToFormState(updatedBook, nextSeriesName));
    setImpressionDraft(updatedBook.impressionText ?? '');
    return nextSeriesName;
  }

  async function handleSaveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!book || !form) return;
    setFeedback(null);
    setInvalidField(null);

    const parsed = parseBookFormState(form);
    if (!parsed.ok) {
      setInvalidField(parsed.field);
      setFeedback({ tone: 'error', message: parsed.message });
      const fieldId = getBookFormFieldId('edit-book', parsed.field);
      requestAnimationFrame(() => {
        document.getElementById(fieldId)?.focus();
      });
      return;
    }

    const {
      ownershipStatus: _ignoredOwnership,
      readingStatus: _ignoredReading,
      ...metadataUpdates
    } = parsed.data;

    setSaving(true);
    const result = await updateBook(book.id, metadataUpdates);
    setSaving(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    await syncBookAndSeriesState(result.data);
    setFeedback({ tone: 'success', message: 'Detalhes do Livro atualizados com sucesso.' });
  }

  async function handleIdentifySeries() {
    if (!book) return;
    menu.closeMenu();
    setIdentifyingSeries(true);
    setIdentifySeriesError(null);
    setFeedback(null);

    const result = await detectSeries({
      title: book.title,
      authors: book.authors,
      language: book.language,
    });
    setIdentifyingSeries(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    if (!result.data.found || !result.data.seriesName) {
      if (result.data.warning) {
        setFeedback({ tone: 'info', message: result.data.warning });
        return;
      }
      setFeedback({
        tone: 'success',
        message: 'Nenhuma Série identificada para este Livro.',
      });
      return;
    }

    setIdentifiedSeries(result.data);
    setActiveModal('identify-series');
  }

  async function handleConfirmIdentifiedSeries(payload: {
    seriesName: string;
    seriesVolume: number | null;
    knownVolumes: DetectedKnownVolume[];
  }) {
    if (!book) return;
    setUpdatingBook(true);
    setIdentifySeriesError(null);
    const result = await updateBook(book.id, {
      seriesName: payload.seriesName,
      seriesVolume: payload.seriesVolume,
      seriesKnownVolumes: payload.knownVolumes,
    });
    setUpdatingBook(false);

    if (!result.ok) {
      setIdentifySeriesError(result.message);
      return;
    }

    const nextSeriesName = await syncBookAndSeriesState(result.data, payload.seriesName);
    setActiveModal(null);
    setIdentifiedSeries(null);
    setFeedback({
      tone: 'success',
      message: `Livro vinculado à Série "${nextSeriesName || payload.seriesName}".`,
    });
  }

  async function handleConfirmDelete() {
    if (!book) return;
    setDeleting(true);
    const result = await deleteBook(book.id);
    setDeleting(false);

    if (!result.ok) {
      setConfirmDeleteOpen(false);
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    navigate('/biblioteca', {
      replace: true,
      state: { statusMessage: `Livro "${book.title}" excluído da Biblioteca.` },
    });
  }

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-4 max-w-[820px] animate-pulse">
        <div className="h-5 w-36 rounded bg-[var(--soft)]" />
        <div className="soft-card rounded-[22px] p-5 flex gap-4">
          <div className="w-[88px] sm:w-[108px] aspect-[2/3] rounded-[var(--radius-cover)] bg-[var(--soft)] shrink-0" />
          <div className="flex-1 space-y-2.5">
            <div className="h-6 w-2/3 rounded bg-[var(--soft)]" />
            <div className="h-4 w-1/3 rounded bg-[var(--soft)]/70" />
          </div>
        </div>
      </div>
    );
  }

  if (notFoundError || !book || !form) {
    return (
      <div className="space-y-5 max-w-[680px]">
        <Link
          to="/biblioteca"
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>Voltar para Biblioteca</span>
        </Link>

        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center space-y-3">
          <h1 className="font-display text-[19px] font-bold text-[var(--ink)]">
            Livro não encontrado
          </h1>
          <p className="text-[14px] text-[var(--muted)]">
            {notFoundError ?? 'Este Livro pode ter sido excluído da sua Biblioteca.'}
          </p>
          <Link
            to="/biblioteca"
            className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px]"
          >
            Voltar para Biblioteca
          </Link>
        </section>
      </div>
    );
  }

  const canRate = canRateReadingStatus(book.readingStatus);
  const canFavorite = canFavoriteReadingStatus(book.readingStatus);
  const canUpdateProgress = book.readingStatus !== 'nao_iniciado';
  const showHundredPercentShortcut =
    book.readingStatus === 'lendo' && book.progressPercent === 100;

  const linkedSeries = book.seriesId
    ? (seriesList.find((item) => item.id === book.seriesId) ?? null)
    : null;

  const returnTo = isBookReturnPath(locationState?.returnTo)
    ? locationState.returnTo
    : '/biblioteca';
  const backLabel =
    returnTo === '/'
      ? 'Voltar para Início'
      : returnTo.startsWith('/biblioteca/prateleiras/')
        ? 'Voltar para Prateleira'
        : returnTo.startsWith('/biblioteca/series/')
          ? 'Voltar para Série'
          : 'Voltar para Biblioteca';

  return (
    <div className="space-y-5 max-w-[820px]">
      {/* Barra superior com voltar + menu '...' */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to={returnTo}
          onClick={(event) => {
            if (!isDetailsDirty || saving) return;
            event.preventDefault();
            setActiveTab('detalhes');
            setConfirmDiscardDetails(true);
          }}
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>{backLabel}</span>
        </Link>

        <div ref={menu.containerRef} className="relative">
          <button
            ref={menu.triggerRef}
            id="book-menu-button"
            type="button"
            aria-label="Mais opções"
            aria-haspopup="menu"
            aria-expanded={menu.open}
            aria-controls={menu.open ? 'book-menu' : undefined}
            onClick={menu.toggleMenu}
            onKeyDown={menu.handleTriggerKeyDown}
            className="w-11 h-11 md:w-9 md:h-9 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] grid place-items-center transition-colors cursor-pointer"
          >
            <MoreHorizontal aria-hidden="true" className="w-5 h-5" />
          </button>

          {menu.open && (
            <div
              ref={menu.menuRef}
              id="book-menu"
              role="menu"
              aria-label="Ações do Livro"
              tabIndex={-1}
              onKeyDown={menu.handleMenuKeyDown}
              className="absolute right-0 mt-2 w-56 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-[var(--shadow-popover)] p-1.5 z-40 space-y-0.5 focus:outline-none"
            >
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  menu.closeMenu();
                  setActiveModal('change-cover');
                }}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors text-left cursor-pointer"
              >
                <ImageIcon aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>Trocar capa</span>
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  menu.closeMenu();
                  setActiveModal('enrich');
                }}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors text-left cursor-pointer"
              >
                <Search aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>Buscar dados nas bases</span>
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={identifyingSeries}
                onClick={() => void handleIdentifySeries()}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors text-left cursor-pointer disabled:opacity-60"
              >
                <Sparkles aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>{identifyingSeries ? 'Identificando Série...' : 'Identificar Série'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  menu.closeMenu();
                  setConfirmDeleteOpen(true);
                }}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--danger)] hover:bg-[var(--accent-tint)] transition-colors text-left cursor-pointer"
              >
                <Trash2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>Excluir Livro</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {feedback && invalidField && (
        <StatusBanner id={feedbackId} tone={feedback.tone} message={feedback.message} />
      )}
      {feedback &&
        !invalidField &&
        activeModal !== 'closure' &&
        activeModal !== 'abandonment' && (
          <Toast
            tone={feedback.tone}
            message={feedback.message}
            actionLabel={undoReadingStatus ? 'Desfazer' : undefined}
            onAction={
              undoReadingStatus
                ? () => {
                    const prevPatch = undoReadingStatus.previousPatch;
                    setUndoReadingStatus(null);
                    setActiveModal(null);
                    void patchCurrentBook(prevPatch, 'Estado de leitura restaurado.');
                  }
                : undefined
            }
            onDismiss={() => {
              setFeedback(null);
              setUndoReadingStatus(null);
            }}
          />
        )}

      {/* Variante B: Cabeçalho horizontal compacto com Favorito, pílulas independentes e faixa de ações rápidas */}
      <section aria-label="Cabeçalho do Livro" className="soft-card rounded-[22px] p-4 sm:p-6 space-y-4">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="w-[92px] sm:w-[114px] shrink-0">
            <BookCover
              title={book.title}
              authors={book.authors}
              coverUrl={book.coverUrl}
              coverSource={book.coverSource}
              priority
            />
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h1 className="font-display text-[19px] sm:text-[28px] font-bold tracking-[-0.03em] leading-[1.2] text-[var(--ink)] break-words">
                  {book.title}
                </h1>
                <p className="text-[14px] text-[var(--muted)] mt-1">
                  {book.authors.join(', ')}
                </p>
                {linkedSeries && (
                  <Link
                    to={`/biblioteca/series/${linkedSeries.id}`}
                    className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 mt-1.5 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline transition-colors"
                  >
                    <LibraryBig aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {linkedSeries.name}
                      {book.seriesVolume !== null
                        ? ` · Vol. ${formatSeriesVolume(book.seriesVolume)}`
                        : ''}
                    </span>
                  </Link>
                )}
              </div>

              <button
                type="button"
                aria-label="Favorito"
                aria-pressed={book.isFavorite}
                disabled={!canFavorite || updatingBook}
                title={
                  canFavorite
                    ? book.isFavorite
                      ? 'Remover dos Favoritos'
                      : 'Marcar como Favorito'
                    : 'Favorito disponível em Lendo, Pausado ou Lido'
                }
                onClick={() => void handleToggleFavorite()}
                className={[
                  'w-11 h-11 md:w-10 md:h-10 rounded-full border grid place-items-center shrink-0 transition-colors',
                  canFavorite
                    ? book.isFavorite
                      ? 'bg-[var(--accent-tint)] border-[var(--accent)]/35 text-[var(--accent)] cursor-pointer'
                      : 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--accent)] cursor-pointer'
                    : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted-soft)] opacity-55 cursor-not-allowed',
                ].join(' ')}
              >
                <Heart
                  aria-hidden="true"
                  className="w-4.5 h-4.5"
                  fill={book.isFavorite ? 'var(--accent)' : 'none'}
                  strokeWidth={2.1}
                />
              </button>
            </div>

            {/* Pílulas de Situação de posse e Estado de leitura estritamente independentes */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative inline-flex items-center">
                <label htmlFor="header-ownership" className="sr-only">
                  Situação de posse
                </label>
                <select
                  id="header-ownership"
                  aria-label="Situação de posse"
                  disabled={updatingBook}
                  value={book.ownershipStatus}
                  onChange={(e) => {
                    void handleOwnershipChange(e.target.value as OwnershipStatus);
                  }}
                  className={[
                    'appearance-none min-h-[44px] md:min-h-0 pl-3.5 md:pl-3 pr-8 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border cursor-pointer outline-2 outline-transparent focus:ring-2 focus:ring-[var(--accent)]/40 transition-colors',
                    OWNERSHIP_PILL_STYLE[book.ownershipStatus],
                  ].join(' ')}
                >
                  {OWNERSHIP_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {OWNERSHIP_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="w-3.5 h-3.5 pointer-events-none absolute right-2.5 opacity-80"
                  strokeWidth={2.3}
                />
              </div>

              <div className="relative inline-flex items-center">
                <label htmlFor="header-reading" className="sr-only">
                  Estado de leitura
                </label>
                <select
                  id="header-reading"
                  aria-label="Estado de leitura"
                  disabled={updatingBook}
                  value={book.readingStatus}
                  onChange={(e) => {
                    void handleReadingStatusChange(e.target.value as ReadingStatus);
                  }}
                  className="appearance-none min-h-[44px] md:min-h-0 pl-3.5 md:pl-3 pr-8 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border border-[var(--accent)]/25 bg-[var(--soft)] text-[var(--accent-dark)] cursor-pointer outline-2 outline-transparent focus:ring-2 focus:ring-[var(--accent)]/40 transition-colors"
                >
                  {READING_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {READING_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="w-3.5 h-3.5 pointer-events-none absolute right-2.5 text-[var(--accent-dark)] opacity-80"
                  strokeWidth={2.3}
                />
              </div>
            </div>

            {book.formats.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {book.formats.map((format) => {
                  const Icon = FORMAT_ICONS[format];
                  return (
                    <span
                      key={format}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-medium bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)]"
                    >
                      <Icon aria-hidden="true" className="w-3.5 h-3.5 text-[var(--muted)]" strokeWidth={2} />
                      <span>{BOOK_FORMAT_LABELS[format]}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Faixa de ações rápidas (Variante B) */}
        <div className="space-y-2 pt-3 border-t border-[var(--border)]">
          <div
            role="group"
            aria-label="Ações rápidas"
            className="grid grid-cols-3 gap-2"
          >
            {book.readingStatus === 'nao_iniciado' ? (
              <button
                type="button"
                disabled={updatingBook}
                onClick={() => void handleReadingStatusChange('lendo')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <BookOpen aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span className="truncate">Iniciar leitura</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!canUpdateProgress || updatingBook}
                onClick={() => setActiveModal('progress')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Gauge aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span className="truncate tabular-nums">
                  {`${book.progressPercent}% · Progresso`}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={!canRate}
              onClick={handleQuickEvaluate}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Star
                aria-hidden="true"
                className="w-4 h-4 shrink-0"
                fill={book.ratingHalfStars ? 'var(--star)' : 'none'}
                stroke={book.ratingHalfStars ? 'var(--star-fg)' : 'currentColor'}
              />
              <span className="truncate tabular-nums">
                {book.ratingHalfStars ? formatHalfStars(book.ratingHalfStars) : 'Avaliar'}
              </span>
            </button>

            <button
              type="button"
              disabled={bookNotes.busy}
              onClick={bookNotes.openCreateModal}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <PenLine aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span className="truncate">Anotar</span>
            </button>
          </div>

          {book.readingStatus === 'nao_iniciado' && (
            <p className="text-[12px] text-[var(--muted)]">
              Inicie a leitura para registrar Progresso de leitura, Avaliação e Favorito.
            </p>
          )}
        </div>
      </section>

      {/* Atalho direto para marcar como Lido quando atingir 100% em Lendo */}
      {showHundredPercentShortcut && (
        <section
          aria-label="Atalho para concluir leitura"
          className="rounded-[20px] bg-[var(--accent-tint)] border border-[var(--accent)]/25 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <p className="font-display text-[15px] font-bold text-[var(--accent-dark)]">
              Você chegou a 100% da leitura!
            </p>
            <p className="text-[13px] text-[var(--ink-2)] mt-0.5">
              Quer marcar este Livro como Lido e registrar sua Avaliação?
            </p>
          </div>
          <button
            type="button"
            disabled={updatingBook}
            onClick={() => void handleReadingStatusChange('lido')}
            className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] cursor-pointer"
          >
            <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
            <span>Marcar como Lido</span>
          </button>
        </section>
      )}

      {/* Sugestão leve para atualizar data de início na releitura (Lido -> Lendo) */}
      {rereadDateSuggestion && book.readingStatus === 'lendo' && (
        <section
          aria-label="Sugestão de data de início da releitura"
          className="rounded-[20px] bg-[var(--surface)] border border-[var(--accent)]/25 shadow-[var(--shadow-sm)] p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-0.5">
            <p className="font-display text-[14px] font-bold text-[var(--ink)]">
              Atualizar data de início para a releitura?
            </p>
            <p className="text-[13px] text-[var(--muted)]">
              A data de início atual está em{' '}
              <strong>{formatIsoDateToBr(book.startedAt) || book.startedAt}</strong>. Você pode
              atualizá-la para hoje ou mantê-la como está.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={updatingBook}
              onClick={() => setRereadDateSuggestion(false)}
              className="inline-flex items-center justify-center min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--soft)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              Manter data atual
            </button>
            <button
              type="button"
              disabled={updatingBook}
              onClick={() => void handleDateChange('startedAt', getLocalTodayIsoDate())}
              className="soft-btn-primary inline-flex items-center justify-center min-h-[44px] md:min-h-0 px-3.5 py-1.5 text-[13px] cursor-pointer"
            >
              Atualizar para hoje
            </button>
          </div>
        </section>
      )}

      {/* Variante B: Abas internas */}
      <div
        role="tablist"
        aria-label="Seções da Ficha do Livro"
        onKeyDown={handleTablistKeyDown}
        className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)]"
      >
        {(
          [
            { key: 'resumo', label: 'Resumo & Avaliação' },
            { key: 'anotacoes', label: `Anotações (${bookNotes.notes.length})` },
            { key: 'detalhes', label: 'Detalhes' },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={setTabRef(tab.key)}
              id={`book-detail-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`book-detail-tabpanel-${tab.key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.key)}
              className={[
                'flex-1 min-h-[44px] md:min-h-0 px-3 py-2 rounded-xl text-[13px] font-semibold tabular-nums transition-colors cursor-pointer',
                selected
                  ? 'bg-[var(--soft)] text-[var(--accent-dark)]'
                  : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--bg)]',
              ].join(' ')}
            >
              <span className="inline-flex items-center justify-center gap-1.5">
                <span>{tab.label}</span>
                {tab.key === 'detalhes' && isDetailsDirty && (
                  <span
                    aria-label="Alterações não salvas"
                    className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0"
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Conteúdo das abas */}
      <div
        role="tabpanel"
        id={`book-detail-tabpanel-${activeTab}`}
        aria-labelledby={`book-detail-tab-${activeTab}`}
        tabIndex={0}
        className="rounded-[22px] focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-4"
      >
      {activeTab === 'resumo' && (
        <div className="space-y-4">
          <ReadingProgressCard
            book={book}
            busy={updatingBook}
            hideProgressButton
            onOpenProgress={() => setActiveModal('progress')}
            onOpenAbandonment={() => setActiveModal('abandonment')}
            onDateChange={(field, value) => void handleDateChange(field, value)}
          />

          <BookEvaluationCard
            book={book}
            busy={updatingBook}
            savingImpression={savingImpression}
            hideFavoriteToggle
            impressionDraft={impressionDraft}
            sectionRef={evaluationSectionRef}
            onImpressionDraftChange={setImpressionDraft}
            onImpressionBlur={() => void commitImpressionSave({ showToast: false })}
            onToggleFavorite={() => void handleToggleFavorite()}
            onRatingChange={(next) => void handleRatingChange(next)}
            onSaveImpression={() => void handleSaveImpression()}
            onClearImpression={() => {
              clearImpressionTimer();
              setImpressionDraft('');
              void patchCurrentBook({ impressionText: null }, 'Impressão geral removida.');
            }}
          />

          {/* Card de Prateleiras do Livro */}
          <section
            aria-label="Prateleiras do Livro"
            className="soft-card rounded-[22px] p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[15px] font-bold text-[var(--ink)]">
                Prateleiras
              </h2>
              <span className="text-[12px] text-[var(--muted)] tabular-nums">
                {bookShelfIds.length === 0
                  ? 'Nenhuma vinculada'
                  : bookShelfIds.length === 1
                    ? '1 Prateleira'
                    : `${bookShelfIds.length} Prateleiras`}
              </span>
            </div>

            <ShelfSelector
              shelves={shelves}
              selectedIds={bookShelfIds}
              busy={updatingBook}
              onToggle={(shelfId) => void handleToggleShelf(shelfId)}
              onCreateShelf={handleCreateAndLinkShelf}
              showOpenLinks
              idPrefix="book-detail"
            />
          </section>

          {/* Card de Resumo (Gêneros, Sinopse e ficha técnica) */}
          <section className="soft-card rounded-[22px] p-5 sm:p-6 space-y-5">
            {book.genres.length > 0 && (
              <div className="space-y-2">
                <h2 className="font-display text-[14px] font-bold text-[var(--ink)]">Gêneros</h2>
                <div className="flex flex-wrap gap-1.5">
                  {book.genres.map((genre) => (
                    <span
                      key={genre}
                      className="px-3 py-1 rounded-full text-[13px] font-medium bg-[var(--soft)]/80 text-[var(--accent-dark)]"
                    >
                      {genre}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {book.synopsis ? (
              <div className="space-y-1.5">
                <h2 className="font-display text-[14px] font-bold text-[var(--ink)]">Sinopse</h2>
                <p className="text-[14px] text-[var(--ink-2)] leading-relaxed whitespace-pre-line">
                  {book.synopsis}
                </p>
              </div>
            ) : (
              <p className="text-[14px] text-[var(--muted)]">
                Nenhuma sinopse registrada ainda. Você pode adicionar informações na aba{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('detalhes')}
                  className="font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
                >
                  Detalhes
                </button>
                .
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[var(--border)] text-[13px]">
              <div>
                <div className="text-[12px] font-medium text-[var(--muted)]">Editora</div>
                <div className="font-semibold text-[var(--ink)] mt-0.5">
                  {book.publisher ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[12px] font-medium text-[var(--muted)]">Ano</div>
                <div className="font-semibold text-[var(--ink)] mt-0.5 tabular-nums">
                  {book.publishedYear ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[12px] font-medium text-[var(--muted)]">Páginas</div>
                <div className="font-semibold text-[var(--ink)] mt-0.5 tabular-nums">
                  {book.totalPages ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-[12px] font-medium text-[var(--muted)]">Idioma</div>
                <div className="font-semibold text-[var(--ink)] mt-0.5">
                  {book.language ?? '—'}
                </div>
              </div>
            </div>

            {(book.isbn || book.externalRating !== null) && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border)] text-[13px]">
                {book.isbn ? (
                  <div className="text-[var(--muted)]">
                    ISBN:{' '}
                    <span className="font-semibold text-[var(--ink)] tabular-nums">
                      {book.isbn}
                    </span>
                  </div>
                ) : (
                  <div />
                )}

                {book.externalRating !== null && (
                  <ExternalRatingBadge
                    rating={book.externalRating}
                    count={book.externalRatingsCount}
                    source={book.externalRatingSource}
                    showSource
                    prefix="Média externa"
                    ariaLabel="Média externa"
                    size="sm"
                  />
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'anotacoes' && (
        <BookNotesTab
          notes={bookNotes.notes}
          filter={bookNotes.filter}
          busy={bookNotes.busy}
          onFilterChange={bookNotes.setFilter}
          onCreateClick={bookNotes.openCreateModal}
          onEditClick={bookNotes.openEditModal}
          onDeleteClick={bookNotes.openDeleteModal}
        />
      )}

      {activeTab === 'detalhes' && (
        <form
          onSubmit={handleSaveDetails}
          noValidate
          className="soft-card rounded-[22px] p-5 sm:p-7 space-y-6"
        >
          <h2 className="sr-only">Detalhes do Livro</h2>
          <BookMetadataFields
            value={form}
            onChange={setForm}
            collapsibleDetails={false}
            showStatusControls={false}
            idPrefix="edit-book"
            seriesSuggestions={seriesList.map((item) => item.name)}
            invalidField={invalidField}
            errorId={feedback?.tone === 'error' ? feedbackId : undefined}
            onClearInvalidField={(field) => {
              if (invalidField === field) setInvalidField(null);
            }}
          />

          {confirmDiscardDetails && (
            <div
              role="alert"
              className="rounded-2xl bg-[var(--accent-tint)] border border-[var(--border-danger)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <p className="text-[13px] font-medium text-[var(--ink-2)]">
                Descartar as alterações feitas nos detalhes deste Livro?
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDiscardDetails(false)}
                  className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
                >
                  Continuar editando
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDiscardDetails(false);
                    setForm(bookToFormState(book, linkedSeries?.name ?? ''));
                  }}
                  className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[var(--border)]">
            <button
              type="button"
              disabled={!isDetailsDirty || saving}
              onClick={() => {
                if (!isDetailsDirty) return;
                setConfirmDiscardDetails(true);
              }}
              className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              Descartar alterações
            </button>

            <button
              type="submit"
              disabled={saving}
              className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[14px] cursor-pointer"
            >
              <Check aria-hidden="true" className="w-4 h-4" strokeWidth={2.5} />
              <span>{saving ? 'Salvando...' : 'Salvar alterações'}</span>
            </button>
          </div>
        </form>
      )}
      </div>

      {/* Painéis acolhedores de Progresso e Transições */}
      <Suspense fallback={null}>
        {activeModal === 'progress' && (
          <ProgressModal
            book={book}
            busy={updatingBook}
            onClose={() => setActiveModal(null)}
            onSaveProgress={handleSaveProgress}
            onMarkAsRead={handleMarkAsReadFromProgress}
          />
        )}

        {activeModal === 'closure' && (
          <ClosureModal
            book={book}
            busy={updatingBook}
            onSkip={() => setActiveModal(null)}
            onUndo={
              undoReadingStatus
                ? () => {
                    const prevPatch = undoReadingStatus.previousPatch;
                    setUndoReadingStatus(null);
                    setActiveModal(null);
                    void patchCurrentBook(prevPatch, 'Estado de leitura restaurado.');
                  }
                : undefined
            }
            onSave={handleSaveClosure}
          />
        )}

        {activeModal === 'abandonment' && (
          <AbandonmentModal
            book={book}
            busy={updatingBook}
            onSkip={() => setActiveModal(null)}
            onUndo={
              undoReadingStatus
                ? () => {
                    const prevPatch = undoReadingStatus.previousPatch;
                    setUndoReadingStatus(null);
                    setActiveModal(null);
                    void patchCurrentBook(prevPatch, 'Estado de leitura restaurado.');
                  }
                : undefined
            }
            onSave={handleSaveAbandonment}
          />
        )}

        {activeModal === 'confirm-reset' && (
          <ConfirmResetModal
            bookTitle={book.title}
            busy={updatingBook}
            onCancel={() => setActiveModal(null)}
            onConfirm={handleConfirmResetToNotStarted}
          />
        )}

        {activeModal === 'enrich' && (
          <EnrichBookModal
            book={book}
            busy={updatingBook}
            onClose={() => setActiveModal(null)}
            onApply={handleApplyEnrichment}
          />
        )}

        {activeModal === 'identify-series' && identifiedSeries && (
          <IdentifySeriesModal
            detection={identifiedSeries}
            busy={updatingBook}
            errorMessage={identifySeriesError}
            onClose={() => {
              setActiveModal(null);
              setIdentifiedSeries(null);
            }}
            onConfirm={handleConfirmIdentifiedSeries}
          />
        )}

        {activeModal === 'change-cover' && (
          <ChangeCoverModal
            bookTitle={book.title}
            bookAuthors={book.authors}
            currentCoverUrl={book.coverUrl}
            currentCoverSource={book.coverSource}
            busy={updatingBook}
            onSelectExternalCover={handleSelectExternalCover}
            onSelectUploadedCover={handleSelectUploadedCover}
            onSelectTypographicCover={handleSelectTypographicCover}
            onClose={() => setActiveModal(null)}
          />
        )}

        {bookNotes.modal?.kind === 'create' && (
          <NoteFormModal
            mode="create"
            book={book}
            busy={bookNotes.busy}
            errorMessage={bookNotes.modalError}
            onClose={bookNotes.closeModal}
            onSubmit={bookNotes.handleCreate}
          />
        )}

        {bookNotes.modal?.kind === 'edit' && (
          <NoteFormModal
            mode="edit"
            book={book}
            initialNote={bookNotes.modal.note}
            busy={bookNotes.busy}
            errorMessage={bookNotes.modalError}
            onClose={bookNotes.closeModal}
            onSubmit={bookNotes.handleUpdate}
          />
        )}

        {bookNotes.modal?.kind === 'delete' && (
          <DeleteNoteModal
            note={bookNotes.modal.note}
            busy={bookNotes.busy}
            onCancel={bookNotes.closeModal}
            onConfirm={bookNotes.handleConfirmDelete}
          />
        )}
      </Suspense>

      {/* Diálogo de confirmação explícita de exclusão */}
      {confirmDeleteOpen && (
        <Dialog
          titleId="delete-book-dialog-title"
          busy={deleting}
          onClose={() => setConfirmDeleteOpen(false)}
          dialogClassName="soft-card w-full max-w-[430px] rounded-[24px] p-6 space-y-4"
        >
          <div className="space-y-1.5">
            <h2
              id="delete-book-dialog-title"
              className="font-display text-[19px] font-bold text-[var(--ink)]"
            >
              Excluir Livro?
            </h2>
            <p className="text-[14px] text-[var(--muted)] leading-relaxed">
              Tem certeza que deseja excluir{' '}
              <strong className="text-[var(--ink)]">{book.title}</strong>? Esta ação remove
              permanentemente o Livro e todos os dados vinculados, incluindo Avaliação,
              Anotações e vínculos com Prateleiras.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDeleteOpen(false)}
              className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-display font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
            >
              {deleting ? 'Excluindo...' : 'Confirmar exclusão'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
