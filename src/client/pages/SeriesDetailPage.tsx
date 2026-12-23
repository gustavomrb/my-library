import {
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  EyeOff,
  LibraryBig,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Star,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  formatHalfStars,
  type Book,
} from '@shared/books';
import type { ExternalBookMetadata } from '@shared/metadata';
import {
  compareSeriesVolumes,
  formatSeriesVolume,
  isKnownVolumeInLibrary,
  type Series,
  type SeriesKnownVolume,
} from '@shared/series';
import { BookCover } from '../components/BookCover';
import { ExternalRatingBadge } from '../components/ExternalBookResultCard';

const RenameSeriesModal = lazy(() =>
  import('../components/SeriesModals').then((m) => ({ default: m.RenameSeriesModal })),
);
const SeriesWishlistEditionModal = lazy(() =>
  import('../components/SeriesWishlistEditionModal').then((m) => ({
    default: m.SeriesWishlistEditionModal,
  })),
);
import { type StatusBannerProps } from '../components/StatusBanner';
import { Toast } from '../components/Toast';
import { useSync } from '../context/SyncContext';
import { useMenuButton } from '../hooks/useMenuButton';
import { useReturnScrollRestoration } from '../hooks/useReturnScrollRestoration';
import { OWNERSHIP_PILL_STYLE } from '../lib/book-ui';
import { createBook, fetchBootstrap } from '../lib/books-api';
import {
  dismissSeriesKnownVolume,
  refreshSeriesKnownVolumes,
  renameSeries,
} from '../lib/series-api';

interface SeriesDetailLocationState {
  statusMessage?: string;
}

type SeriesSequenceItem =
  | { kind: 'book'; volumeNumber: number | null; title: string; book: Book }
  | { kind: 'missing'; volumeNumber: number | null; title: string; volume: SeriesKnownVolume };

function isMainSeriesVolume(volumeNumber: number | null): boolean {
  return volumeNumber !== null && Number.isInteger(volumeNumber) && volumeNumber >= 1;
}

export function SeriesDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { snapshot } = useSync();
  const cachedSeries = id ? (snapshot?.series.find((item) => item.id === id) ?? null) : null;
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as SeriesDetailLocationState | null;

  const [series, setSeries] = useState<Series | null>(cachedSeries);
  const [books, setBooks] = useState<Book[]>(() =>
    cachedSeries && snapshot
      ? snapshot.books.filter((book) => book.seriesId === cachedSeries.id)
      : [],
  );
  const [knownVolumes, setKnownVolumes] = useState<SeriesKnownVolume[]>(() =>
    cachedSeries && snapshot
      ? snapshot.seriesKnownVolumes.filter((volume) => volume.seriesId === cachedSeries.id)
      : [],
  );

  const [loading, setLoading] = useState(() => !cachedSeries);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(
    locationState?.statusMessage
      ? { tone: 'success', message: locationState.statusMessage }
      : null,
  );

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyVolumeId, setBusyVolumeId] = useState<string | null>(null);
  const [wishlistVolume, setWishlistVolume] = useState<SeriesKnownVolume | null>(null);
  const [wishlistError, setWishlistError] = useState<string | null>(null);
  const [undoDismissVolume, setUndoDismissVolume] = useState<SeriesKnownVolume | null>(null);
  const pendingDismissRef = useRef<{
    seriesId: string;
    volume: SeriesKnownVolume;
    previousVolumes: SeriesKnownVolume[];
    timerId: number;
  } | null>(null);

  const commitPendingDismiss = useCallback(async () => {
    const pending = pendingDismissRef.current;
    if (!pending) return;
    pendingDismissRef.current = null;
    window.clearTimeout(pending.timerId);
    setUndoDismissVolume(null);

    const result = await dismissSeriesKnownVolume(pending.seriesId, pending.volume.id);
    if (!result.ok) {
      setKnownVolumes(pending.previousVolumes);
      setFeedback({ tone: 'error', message: result.message });
      return;
    }
    setKnownVolumes((prev) =>
      prev.map((item) => (item.id === pending.volume.id ? result.data.volume : item)),
    );
  }, []);

  const commitPendingDismissRef = useRef(commitPendingDismiss);
  commitPendingDismissRef.current = commitPendingDismiss;

  useEffect(() => {
    return () => {
      void commitPendingDismissRef.current();
    };
  }, []);

  useEffect(() => {
    if (!snapshot || !id || pendingDismissRef.current) return;
    const syncedSeries = snapshot.series.find((item) => item.id === id);
    if (!syncedSeries) return;
    setSeries(syncedSeries);
    setBooks(snapshot.books.filter((book) => book.seriesId === syncedSeries.id));
    setKnownVolumes(
      snapshot.seriesKnownVolumes.filter((volume) => volume.seriesId === syncedSeries.id),
    );
  }, [snapshot, id]);

  const menu = useMenuButton();
  const { returnTo: currentReturnTo, onBookOpen: handleBookOpen } =
    useReturnScrollRestoration(loading);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) {
        setNotFoundError('Série não encontrada.');
        setLoading(false);
        return;
      }
      if (!cachedSeries) {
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

      const found = result.data.series.find((item) => item.id === id) ?? null;
      if (!found) {
        setNotFoundError('Série não encontrada.');
      } else {
        setSeries(found);
        setBooks(result.data.books.filter((book) => book.seriesId === found.id));
        setKnownVolumes(
          result.data.seriesKnownVolumes.filter((volume) => volume.seriesId === found.id),
        );
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  const missingVolumes = useMemo(
    () =>
      knownVolumes.filter(
        (volume) => !volume.dismissed && !isKnownVolumeInLibrary(volume, books),
      ),
    [knownVolumes, books],
  );

  const sequenceItems = useMemo<SeriesSequenceItem[]>(() => {
    const items: SeriesSequenceItem[] = [
      ...books.map((book) => ({
        kind: 'book' as const,
        volumeNumber: book.seriesVolume,
        title: book.title,
        book,
      })),
      ...missingVolumes.map((volume) => ({
        kind: 'missing' as const,
        volumeNumber: volume.volumeNumber,
        title: volume.title,
        volume,
      })),
    ];
    items.sort(compareSeriesVolumes);
    return items;
  }, [books, missingVolumes]);

  const { mainItems, extraItems } = useMemo(() => {
    const main: SeriesSequenceItem[] = [];
    const extras: SeriesSequenceItem[] = [];
    for (const item of sequenceItems) {
      if (isMainSeriesVolume(item.volumeNumber)) {
        main.push(item);
      } else {
        extras.push(item);
      }
    }
    return { mainItems: main, extraItems: extras };
  }, [sequenceItems]);

  const summary = useMemo(() => {
    const ownedCount = books.filter((book) => book.ownershipStatus === 'no_acervo').length;
    const readCount = books.filter((book) => book.readingStatus === 'lido').length;
    return {
      totalInLibrary: books.length,
      ownedCount,
      readCount,
      missingCount: missingVolumes.length,
    };
  }, [books, missingVolumes.length]);

  async function handleRename(nextName: string) {
    if (!series) return;
    setRenaming(true);
    setRenameError(null);
    const result = await renameSeries(series.id, { name: nextName });
    setRenaming(false);

    if (!result.ok) {
      setRenameError(result.message);
      return;
    }

    setRenameOpen(false);
    if (result.data.mergedFromId) {
      const mergedMessage = `Séries unificadas em "${result.data.series.name}".`;
      setFeedback({ tone: 'success', message: mergedMessage });
      navigate(`/biblioteca/series/${result.data.series.id}`, {
        replace: true,
        state: {
          statusMessage: mergedMessage,
        },
      });
      return;
    }

    setSeries(result.data.series);
    setFeedback({
      tone: 'success',
      message: `Série renomeada para "${result.data.series.name}".`,
    });
  }

  async function handleRefreshKnownVolumes() {
    if (!series) return;
    menu.closeMenu();
    setRefreshing(true);
    setFeedback(null);

    const result = await refreshSeriesKnownVolumes(series.id);
    setRefreshing(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    setSeries(result.data.series);
    setKnownVolumes(result.data.knownVolumes);

    if (result.data.warning) {
      setFeedback({ tone: 'info', message: result.data.warning });
      return;
    }

    const { addedCount, updatedCount } = result.data;
    const message =
      addedCount > 0
        ? `Volumes conhecidos atualizados (${addedCount} ${addedCount === 1 ? 'novo volume encontrado' : 'novos volumes encontrados'}).`
        : updatedCount > 0
          ? 'Metadados dos volumes conhecidos atualizados.'
          : 'Volumes conhecidos já estão atualizados.';
    setFeedback({ tone: 'success', message });
  }

  function handleOpenWishlistEditionModal(volume: SeriesKnownVolume) {
    setWishlistError(null);
    setWishlistVolume(volume);
  }

  async function handleConfirmWishlistEdition(candidate: ExternalBookMetadata) {
    if (!series || !wishlistVolume) return;
    setBusyVolumeId(wishlistVolume.id);
    setWishlistError(null);
    setFeedback(null);

    const coverUrl = candidate.coverUrl ?? wishlistVolume.coverUrl;
    const result = await createBook({
      title: candidate.title,
      authors:
        candidate.authors.length > 0
          ? candidate.authors
          : wishlistVolume.authors.length > 0
            ? wishlistVolume.authors
            : ['Autor não informado'],
      isbn: candidate.isbn ?? wishlistVolume.isbn,
      language: candidate.language,
      publisher: candidate.publisher,
      publishedYear: candidate.publishedYear,
      totalPages: candidate.totalPages,
      synopsis: candidate.synopsis,
      genres: candidate.genres,
      formats: candidate.readingFormat ? [candidate.readingFormat] : [],
      coverUrl,
      coverSource: coverUrl ? 'external' : 'typographic',
      externalRating: candidate.externalRating ?? wishlistVolume.externalRating,
      externalRatingsCount:
        candidate.externalRatingsCount ?? wishlistVolume.externalRatingsCount,
      externalRatingSource:
        candidate.externalRatingSource ?? wishlistVolume.externalRatingSource,
      ownershipStatus: 'lista_de_desejos',
      readingStatus: 'nao_iniciado',
      seriesId: series.id,
      seriesVolume: wishlistVolume.volumeNumber,
    });

    setBusyVolumeId(null);

    if (!result.ok) {
      setWishlistError(result.message);
      return;
    }

    setWishlistVolume(null);
    setBooks((prev) =>
      prev.some((item) => item.id === result.data.id)
        ? prev.map((item) => (item.id === result.data.id ? result.data : item))
        : [...prev, result.data],
    );
    setFeedback({
      tone: 'success',
      message: `"${result.data.title}" adicionado à Lista de desejos.`,
    });
  }

  function handleAddMissingToLibrary(volume: SeriesKnownVolume) {
    if (!series) return;
    navigate('/adicionar?posse=no_acervo', {
      state: {
        prefillKnownVolume: {
          title: volume.title,
          authors: volume.authors,
          isbn: volume.isbn,
          coverUrl: volume.coverUrl,
          externalRating: volume.externalRating,
          externalRatingsCount: volume.externalRatingsCount,
          externalRatingSource: volume.externalRatingSource,
          externalProvider: volume.externalProvider,
          externalWorkId: volume.externalWorkId,
          seriesName: series.name,
          seriesVolume: volume.volumeNumber,
        },
      },
    });
  }

  async function handleDismissKnownVolume(volume: SeriesKnownVolume) {
    if (!series) return;
    await commitPendingDismiss();
    setFeedback(null);

    const previousVolumes = knownVolumes;
    setKnownVolumes((prev) =>
      prev.map((item) => (item.id === volume.id ? { ...item, dismissed: true } : item)),
    );
    setUndoDismissVolume(volume);

    const timerId = window.setTimeout(() => {
      void commitPendingDismissRef.current();
    }, 5500);

    pendingDismissRef.current = {
      seriesId: series.id,
      volume,
      previousVolumes,
      timerId,
    };
  }

  function handleUndoDismissVolume() {
    const pending = pendingDismissRef.current;
    if (!pending) return;
    pendingDismissRef.current = null;
    window.clearTimeout(pending.timerId);
    setKnownVolumes(pending.previousVolumes);
    setUndoDismissVolume(null);
    setFeedback({
      tone: 'success',
      message: `"${pending.volume.title}" restaurado nesta Série.`,
    });
  }

  function renderSequenceItem(entry: SeriesSequenceItem) {
    const volumeBadge =
      entry.volumeNumber !== null ? `Vol. ${formatSeriesVolume(entry.volumeNumber)}` : 'Sem nº';

    if (entry.kind === 'book') {
      const { book } = entry;
      return (
        <li key={`book-${book.id}`}>
          <Link
            to={`/livros/${book.id}`}
            state={{ returnTo: currentReturnTo }}
            onClick={handleBookOpen}
            className="group soft-card rounded-[20px] p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4 hover:border-[var(--accent)]/40 transition-colors"
          >
            <div className="w-14 sm:w-16 shrink-0">
              <BookCover
                title={book.title}
                authors={book.authors}
                coverUrl={book.coverUrl}
                coverSource={book.coverSource}
                compact
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[12px] font-bold bg-[var(--soft)] text-[var(--accent-dark)]">
                  {volumeBadge}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[12px] font-semibold ${OWNERSHIP_PILL_STYLE[book.ownershipStatus]}`}
                >
                  {OWNERSHIP_STATUS_LABELS[book.ownershipStatus]}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)]">
                  {book.readingStatus === 'lido' && (
                    <CheckCircle2 aria-hidden="true" className="w-3 h-3 text-[var(--accent)]" />
                  )}
                  <span>{READING_STATUS_LABELS[book.readingStatus]}</span>
                  {book.readingStatus === 'lendo' && book.progressPercent > 0 && (
                    <span className="tabular-nums">· {book.progressPercent}%</span>
                  )}
                </span>
              </div>

              <div>
                <h3 className="font-display text-[15px] font-bold text-[var(--ink)] group-hover:text-[var(--accent-dark)] transition-colors truncate">
                  {book.title}
                </h3>
                <p className="text-[13px] text-[var(--muted)] truncate">
                  {book.authors.join(', ')}
                </p>
              </div>

              {book.ratingHalfStars !== null && (
                <span
                  role="img"
                  aria-label={`Avaliação ${formatHalfStars(book.ratingHalfStars)} estrelas`}
                  title="Sua Avaliação"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--star-bg)] text-[var(--star-fg)] text-[12px] font-bold tabular-nums"
                >
                  <Star aria-hidden="true" className="w-3 h-3 fill-current" strokeWidth={2} />
                  <span aria-hidden="true">{formatHalfStars(book.ratingHalfStars)}</span>
                </span>
              )}
            </div>
          </Link>
        </li>
      );
    }

    const { volume } = entry;
    const isBusy = busyVolumeId === volume.id;

    return (
      <li key={`missing-${volume.id}`}>
        <article
          aria-label={`Volume fora da Biblioteca: ${volume.title}`}
          className="rounded-[20px] border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/75 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4"
        >
          <div className="flex items-center gap-3.5 flex-1 min-w-0">
            <div className="w-14 sm:w-16 shrink-0 opacity-85">
              <BookCover
                title={volume.title}
                authors={volume.authors}
                coverUrl={volume.coverUrl}
                coverSource={volume.coverUrl ? 'external' : 'typographic'}
                compact
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[12px] font-bold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)]">
                  {volumeBadge}
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--bg)] text-[var(--muted)] border border-dashed border-[var(--border-strong)]">
                  Fora da Biblioteca
                </span>
              </div>

              <h3 className="font-display text-[15px] font-bold text-[var(--ink)] truncate">
                {volume.title}
              </h3>
              {volume.authors.length > 0 && (
                <p className="text-[13px] text-[var(--muted)] truncate">
                  {volume.authors.join(', ')}
                </p>
              )}
              {volume.externalRating !== null && (
                <div className="pt-0.5">
                  <ExternalRatingBadge
                    rating={volume.externalRating}
                    count={volume.externalRatingsCount}
                    source={volume.externalRatingSource}
                    showSource
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleOpenWishlistEditionModal(volume)}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <BookmarkPlus aria-hidden="true" className="w-3.5 h-3.5" />
              <span>+ Lista de desejos</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleAddMissingToLibrary(volume)}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 rounded-xl text-[13px] font-semibold border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Plus aria-hidden="true" className="w-3.5 h-3.5" />
              <span>+ Adicionar</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleDismissKnownVolume(volume)}
              aria-label={`Dispensar ${volume.title}`}
              className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-3 md:px-2.5 py-2 rounded-xl text-[13px] font-medium text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <EyeOff aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Dispensar</span>
            </button>
          </div>
        </article>
      </li>
    );
  }

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-5 animate-pulse">
        <div className="h-5 w-32 rounded bg-[var(--soft)]" />
        <div className="h-8 w-1/2 rounded bg-[var(--soft)]" />
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-28 rounded-[20px] bg-[var(--soft)]/70" />
          ))}
        </div>
      </div>
    );
  }

  if (notFoundError || !series) {
    return (
      <div className="space-y-4">
        <Link
          to="/biblioteca?secao=series"
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>Voltar para Séries</span>
        </Link>
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <LibraryBig aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
          </div>
          <h1 className="font-display text-[19px] font-bold text-[var(--ink)]">
            {notFoundError ?? 'Série não encontrada.'}
          </h1>
          <p className="text-[14px] text-[var(--muted)] mt-1">
            Esta Série pode ter sido unificada ou removida automaticamente quando seu último Livro
            foi desvinculado.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/biblioteca?secao=series"
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>Voltar para Séries</span>
        </Link>

        <div className="relative" ref={menu.containerRef}>
          <button
            ref={menu.triggerRef}
            id="series-menu-button"
            type="button"
            aria-label="Mais opções da Série"
            aria-haspopup="menu"
            aria-expanded={menu.open}
            aria-controls={menu.open ? 'series-menu' : undefined}
            onClick={menu.toggleMenu}
            onKeyDown={menu.handleTriggerKeyDown}
            className="w-11 h-11 md:w-9 md:h-9 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] grid place-items-center transition-colors cursor-pointer"
          >
            <MoreHorizontal aria-hidden="true" className="w-5 h-5" />
          </button>

          {menu.open && (
            <div
              ref={menu.menuRef}
              id="series-menu"
              role="menu"
              aria-label="Ações da Série"
              tabIndex={-1}
              onKeyDown={menu.handleMenuKeyDown}
              className="absolute right-0 mt-2 w-60 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-[var(--shadow-popover)] p-1.5 z-40 space-y-0.5 focus:outline-none"
            >
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={refreshing}
                onClick={() => void handleRefreshKnownVolumes()}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors text-left cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`w-4 h-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`}
                />
                <span>Atualizar volumes conhecidos</span>
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  menu.closeMenu();
                  setRenameError(null);
                  setRenameOpen(true);
                }}
                className="w-full flex items-center gap-2.5 min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors text-left cursor-pointer"
              >
                <Pencil aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span>Renomear Série</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <header className="soft-card rounded-[22px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] leading-[1.2] text-[var(--ink)] break-words">
              {series.name}
            </h1>
          </div>

          {refreshing && (
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-dark)] bg-[var(--soft)] px-3 py-1.5 rounded-full self-start">
              <RefreshCw aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />
              <span>Atualizando volumes...</span>
            </span>
          )}
        </div>

        <dl
          aria-label="Resumo da Série"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1"
        >
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5">
            <dt className="text-[12px] font-medium text-[var(--muted)]">Na Biblioteca</dt>
            <dd className="font-display text-[19px] font-bold text-[var(--ink)] mt-0.5 tabular-nums">
              {summary.totalInLibrary}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5">
            <dt className="text-[12px] font-medium text-[var(--muted)]">No acervo</dt>
            <dd className="font-display text-[19px] font-bold text-[var(--ink)] mt-0.5 tabular-nums">
              {summary.ownedCount}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5">
            <dt className="text-[12px] font-medium text-[var(--muted)]">Lidos</dt>
            <dd className="font-display text-[19px] font-bold text-[var(--ink)] mt-0.5 tabular-nums">
              {summary.readCount}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] px-3.5 py-2.5">
            <dt className="text-[12px] font-medium text-[var(--muted)]">Faltantes</dt>
            <dd className="font-display text-[19px] font-bold text-[var(--accent-dark)] mt-0.5 tabular-nums">
              {summary.missingCount}
            </dd>
          </div>
        </dl>
      </header>

      {undoDismissVolume && (
        <Toast
          tone="info"
          message={`"${undoDismissVolume.title}" dispensado desta Série.`}
          actionLabel="Desfazer"
          onAction={handleUndoDismissVolume}
          onDismiss={() => void commitPendingDismiss()}
          autoHideMs={0}
        />
      )}
      {!undoDismissVolume && feedback && (
        <Toast
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <section aria-label="Volumes da Série" className="space-y-6">
        {mainItems.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
                Série principal
              </h2>
              <span className="text-[12px] text-[var(--muted)] tabular-nums">
                {mainItems.length} {mainItems.length === 1 ? 'volume' : 'volumes'}
              </span>
            </div>

            <ol aria-label="Série principal" className="space-y-3">
              {mainItems.map(renderSequenceItem)}
            </ol>
          </div>
        )}

        {extraItems.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
                Extras e derivados
              </h2>
              <span className="text-[12px] text-[var(--muted)] tabular-nums">
                {extraItems.length} {extraItems.length === 1 ? 'volume' : 'volumes'}
              </span>
            </div>

            <ol aria-label="Extras e derivados" className="space-y-3">
              {extraItems.map(renderSequenceItem)}
            </ol>
          </div>
        )}
      </section>

      {renameOpen && (
        <Suspense fallback={null}>
          <RenameSeriesModal
            initialName={series.name}
            busy={renaming}
            errorMessage={renameError}
            onClose={() => setRenameOpen(false)}
            onSubmit={handleRename}
          />
        </Suspense>
      )}

      {wishlistVolume && (
        <Suspense fallback={null}>
          <SeriesWishlistEditionModal
            seriesName={series.name}
            volume={wishlistVolume}
            saving={busyVolumeId === wishlistVolume.id}
            errorMessage={wishlistError}
            onClose={() => {
              if (busyVolumeId === wishlistVolume.id) return;
              setWishlistVolume(null);
              setWishlistError(null);
            }}
            onConfirm={handleConfirmWishlistEdition}
          />
        </Suspense>
      )}
    </div>
  );
}
