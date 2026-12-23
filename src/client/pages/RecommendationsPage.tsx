import { BookOpen, Compass, RefreshCw, Settings, ShieldCheck } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getLocalTodayIsoDate, type Book, type BookFormat, type CreateBookInput } from '@shared/books';
import type { ExternalEdition, ExternalWork } from '@shared/metadata';
import {
  MIN_BOOKS_WITH_SIGNAL,
  countBooksWithRecommendationSignal,
  hasNewSignalsSinceCache,
  type RecommendationCard,
  type RecommendationsCache,
} from '@shared/recommendations';
import { RecommendationCardItem } from '../components/RecommendationCardItem';
import type {
  RecommendationAlreadyReadConfirmPayload,
  RecommendationWishlistConfirmPayload,
} from '../components/RecommendationEditionModal';

const RecommendationEditionModal = lazy(() =>
  import('../components/RecommendationEditionModal').then((m) => ({
    default: m.RecommendationEditionModal,
  })),
);
import { StatusBanner } from '../components/StatusBanner';
import { Toast } from '../components/Toast';
import { useSync } from '../context/SyncContext';
import { createBook, fetchBootstrap } from '../lib/books-api';
import { buildRecommendationSearchQuery } from '../lib/recommendation-editions';
import {
  dismissRecommendation,
  generateRecommendations,
  updateRecommendationItem,
} from '../lib/recommendations-api';

interface PendingDismissState {
  card: RecommendationCard;
  previousCache: RecommendationsCache;
  timerId: number;
}

function removeCardFromCache(
  current: RecommendationsCache,
  cardId: string,
): RecommendationsCache {
  return {
    ...current,
    payload: {
      forYou: current.payload.forYou.filter((item) => item.id !== cardId),
      becauseYouRead: current.payload.becauseYouRead
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => item.id !== cardId),
        }))
        .filter((group) => group.items.length > 0),
    },
  };
}

export function RecommendationsPage() {
  const navigate = useNavigate();
  const { isOnline, snapshot } = useSync();
  const [books, setBooks] = useState<Book[]>(() => snapshot?.books ?? []);
  const [cache, setCache] = useState<RecommendationsCache | null>(
    () => snapshot?.recommendationsCache ?? null,
  );
  const [loading, setLoading] = useState(() => !snapshot);
  const [generating, setGenerating] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [editionModal, setEditionModal] = useState<{
    card: RecommendationCard;
    mode: 'wishlist' | 'already_read';
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [undoDismissCard, setUndoDismissCard] = useState<RecommendationCard | null>(null);
  const pendingDismissRef = useRef<PendingDismissState | null>(null);

  const commitPendingDismiss = useCallback(async (options: { keepalive?: boolean } = {}) => {
    const pending = pendingDismissRef.current;
    if (!pending) return;
    pendingDismissRef.current = null;
    window.clearTimeout(pending.timerId);
    setUndoDismissCard(null);

    const payload = {
      itemId: pending.card.id,
      title: pending.card.title,
      authors: pending.card.authors,
      isbn: pending.card.isbn,
    };

    if (options.keepalive) {
      if (isOnline && typeof fetch === 'function') {
        void fetch('/api/recommendations/dismiss', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true,
        }).catch(() => {});
        return;
      }
      void dismissRecommendation(payload);
      return;
    }

    const res = await dismissRecommendation(payload);
    if (res.ok) {
      setCache(res.data.cache);
    } else {
      setCache(pending.previousCache);
      setErrorMessage(res.message);
    }
  }, [isOnline]);

  const commitPendingDismissRef = useRef(commitPendingDismiss);
  commitPendingDismissRef.current = commitPendingDismiss;

  useEffect(() => {
    function handlePageHide() {
      void commitPendingDismissRef.current({ keepalive: true });
    }
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      void commitPendingDismissRef.current({ keepalive: true });
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!snapshot) {
      setLoading(true);
    }
    const res = await fetchBootstrap();
    if (res.ok) {
      setBooks(res.data.books);
      setCache(res.data.recommendationsCache);
      setErrorMessage(null);
    } else {
      setErrorMessage(res.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!snapshot || pendingDismissRef.current) return;
    setBooks(snapshot.books);
    if (snapshot.recommendationsCache) {
      setCache(snapshot.recommendationsCache);
    }
  }, [snapshot]);

  const signalCount = useMemo(() => countBooksWithRecommendationSignal(books), [books]);
  const hasEnoughSignal = signalCount >= MIN_BOOKS_WITH_SIGNAL;
  const shouldSuggestRefresh = useMemo(
    () => hasEnoughSignal && hasNewSignalsSinceCache(cache, books),
    [hasEnoughSignal, cache, books],
  );

  async function handleGenerate() {
    await commitPendingDismiss();
    setGenerating(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    const res = await generateRecommendations();
    if (res.ok) {
      setCache(res.data.cache);
      setSuccessMessage('Novas Recomendações prontas para você explorar.');
    } else {
      setErrorMessage(res.message);
    }
    setGenerating(false);
  }

  async function saveRecommendationAsBook(
    card: RecommendationCard,
    options: {
      work: ExternalWork;
      edition: ExternalEdition;
      synopsis: string | null;
      formats: BookFormat[];
      bookOverrides: Omit<
        CreateBookInput,
        | 'title'
        | 'authors'
        | 'isbn'
        | 'language'
        | 'publisher'
        | 'publishedYear'
        | 'totalPages'
        | 'synopsis'
        | 'genres'
        | 'formats'
        | 'coverUrl'
        | 'coverSource'
        | 'externalRating'
        | 'externalRatingsCount'
        | 'externalRatingSource'
      >;
      itemStatus: 'saved_wishlist' | 'saved_read';
      successText: string;
    },
  ): Promise<boolean> {
    await commitPendingDismiss();
    setBusyItemId(card.id);
    setErrorMessage(null);
    setSuccessMessage(null);

    const { work, edition } = options;
    const savedTitle = edition.title || work.title || card.title;
    const savedAuthors = work.authors.length > 0 ? work.authors : card.authors;

    const created = await createBook({
      title: savedTitle,
      authors: savedAuthors,
      isbn: edition.isbn,
      language: edition.language,
      publisher: edition.publisher,
      publishedYear: edition.publishedYear,
      totalPages: edition.totalPages,
      synopsis: options.synopsis,
      genres: work.genres,
      formats: options.formats,
      coverUrl: edition.coverUrl,
      coverSource: edition.coverUrl ? 'external' : 'typographic',
      externalRating: work.externalRating,
      externalRatingsCount: work.externalRatingsCount,
      externalRatingSource: work.externalRatingSource,
      ...options.bookOverrides,
    });

    if (!created.ok) {
      setErrorMessage(created.message);
      setBusyItemId(null);
      return false;
    }

    setBooks((prev) => [created.data, ...prev]);

    const updated = await updateRecommendationItem(card.id, {
      status: options.itemStatus,
      savedBookId: created.data.id,
    });
    if (updated.ok) {
      setCache(updated.data.cache);
      setSuccessMessage(options.successText);
    } else {
      setErrorMessage(updated.message);
    }

    setBusyItemId(null);
    return updated.ok;
  }

  async function handleConfirmWishlist(payload: RecommendationWishlistConfirmPayload) {
    if (!editionModal) return;
    const { card } = editionModal;
    const savedTitle = payload.edition.title || payload.work.title || card.title;
    const ok = await saveRecommendationAsBook(card, {
      work: payload.work,
      edition: payload.edition,
      synopsis: payload.synopsis,
      formats: payload.edition.readingFormat ? [payload.edition.readingFormat] : [],
      bookOverrides: {
        ownershipStatus: 'lista_de_desejos',
        readingStatus: 'nao_iniciado',
      },
      itemStatus: 'saved_wishlist',
      successText: `"${savedTitle}" foi salvo na sua Lista de desejos.`,
    });
    if (ok) {
      setEditionModal(null);
    }
  }

  async function handleConfirmAlreadyRead(payload: RecommendationAlreadyReadConfirmPayload) {
    if (!editionModal) return;
    const { card } = editionModal;
    const savedTitle = payload.edition.title || payload.work.title || card.title;
    const ok = await saveRecommendationAsBook(card, {
      work: payload.work,
      edition: payload.edition,
      synopsis: payload.synopsis,
      formats: payload.formats,
      bookOverrides: {
        ownershipStatus: 'nao_possuo',
        readingStatus: 'lido',
        progressPercent: 100,
        currentPage: payload.edition.totalPages,
        finishedAt: getLocalTodayIsoDate(),
        ratingHalfStars: payload.ratingHalfStars,
        isFavorite: payload.isFavorite,
      },
      itemStatus: 'saved_read',
      successText: `"${savedTitle}" foi registrado como Lido na sua Biblioteca.`,
    });
    if (ok) {
      setEditionModal(null);
    }
  }

  function handleSearchByTitleAuthor(card: RecommendationCard) {
    const query = buildRecommendationSearchQuery(card);
    const params = new URLSearchParams({ q: query });
    if (editionModal?.mode === 'wishlist') {
      params.set('posse', 'lista_de_desejos');
    }
    setEditionModal(null);
    navigate(`/adicionar?${params.toString()}`);
  }

  async function handleDismiss(card: RecommendationCard) {
    if (!cache) return;
    await commitPendingDismiss();
    setErrorMessage(null);
    setSuccessMessage(null);

    const previousCache = cache;
    const optimisticCache = removeCardFromCache(previousCache, card.id);
    setCache(optimisticCache);
    setUndoDismissCard(card);

    const timerId = window.setTimeout(() => {
      void commitPendingDismissRef.current();
    }, 5500);

    pendingDismissRef.current = {
      card,
      previousCache,
      timerId,
    };
  }

  function handleUndoDismiss() {
    const pending = pendingDismissRef.current;
    if (!pending) return;
    pendingDismissRef.current = null;
    window.clearTimeout(pending.timerId);
    setCache(pending.previousCache);
    setUndoDismissCard(null);
    setSuccessMessage(`"${pending.card.title}" restaurado nas Recomendações.`);
  }

  const hasCards =
    cache !== null &&
    (cache.payload.forYou.length > 0 ||
      cache.payload.becauseYouRead.some((group) => group.items.length > 0));

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
              Recomendações
            </h1>
            <p className="text-[14px] text-[var(--muted)] mt-1">
              Descobertas fora da sua Biblioteca, mantendo suas Anotações e textos livres 100%
              privados.
            </p>
            {cache?.generatedAt && (
              <p className="text-[12px] text-[var(--muted)] mt-1 tabular-nums">
                Geradas em{' '}
                {new Intl.DateTimeFormat('pt-BR', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                }).format(new Date(cache.generatedAt))}
              </p>
            )}
          </div>

          <Link
            to="/configuracoes"
            aria-label="Configurações"
            className="md:hidden w-11 h-11 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] grid place-items-center shrink-0 hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors"
          >
            <Settings aria-hidden="true" className="w-[18px] h-[18px]" strokeWidth={2} />
          </Link>
        </div>

        {!loading && hasEnoughSignal && (
          <button
            type="button"
            disabled={generating || !isOnline}
            aria-describedby={!isOnline ? 'recs-offline-banner' : undefined}
            onClick={() => void handleGenerate()}
            className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw aria-hidden="true" className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
            {generating
              ? 'Gerando Recomendações...'
              : cache
                ? 'Gerar novas Recomendações'
                : 'Gerar Recomendações'}
          </button>
        )}
      </header>

      {!isOnline && (
        <StatusBanner
          id="recs-offline-banner"
          tone="info"
          message="Você está sem conexão. Gerar novas Recomendações precisa de internet, mas sua última leva em cache continua disponível."
        />
      )}
      {errorMessage && (
        <Toast
          tone="error"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      )}
      {!errorMessage && undoDismissCard && (
        <Toast
          tone="info"
          message={`"${undoDismissCard.title}" ocultado das Recomendações.`}
          actionLabel="Desfazer"
          onAction={handleUndoDismiss}
          onDismiss={() => void commitPendingDismiss()}
          autoHideMs={0}
        />
      )}
      {!errorMessage && !undoDismissCard && successMessage && (
        <Toast
          tone="success"
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      {shouldSuggestRefresh && (
        <div
          role="status"
          className="rounded-[18px] bg-[var(--soft)] border border-[var(--border)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <p className="text-[13px] text-[var(--ink-2)]">
            Você registrou novas leituras ou Avaliações desde esta leva. Atualize para refletir seu
            gosto recente.
          </p>
          <button
            type="button"
            disabled={generating || !isOnline}
            aria-describedby={!isOnline ? 'recs-offline-banner' : undefined}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline transition-colors cursor-pointer self-start sm:self-auto shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            Atualizar agora
          </button>
        </div>
      )}

      {loading ? (
        <div aria-busy="true" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="soft-card rounded-[22px] p-4 sm:p-5 space-y-3.5 animate-pulse"
            >
              <div className="flex gap-3.5">
                <div className="w-[74px] sm:w-[82px] aspect-[2/3] rounded-[var(--radius-cover)] bg-[var(--soft)] shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-4 w-3/4 rounded bg-[var(--soft)]" />
                  <div className="h-3.5 w-1/2 rounded bg-[var(--soft)]/70" />
                  <div className="h-5 w-20 rounded-full bg-[var(--soft)]/60" />
                </div>
              </div>
              <div className="h-14 rounded-[14px] bg-[var(--bg)]" />
            </div>
          ))}
        </div>
      ) : !hasEnoughSignal && !hasCards ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <BookOpen aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
          </div>
          <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
            Falta pouco para calibrar seu gosto
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1.5 max-w-[48ch] leading-relaxed">
            Para gerar Recomendações sob medida, registre pelo menos{' '}
            <strong className="text-[var(--ink-2)]">{MIN_BOOKS_WITH_SIGNAL} Livros com sinal</strong>{' '}
            na sua Biblioteca (em <strong className="text-[var(--ink-2)]">Lido</strong>,{' '}
            <strong className="text-[var(--ink-2)]">Lendo</strong>, marcados como{' '}
            <strong className="text-[var(--ink-2)]">Favorito</strong> ou com{' '}
            <strong className="text-[var(--ink-2)]">Avaliação</strong>).
          </p>

          <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-[var(--soft)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--ink-2)] tabular-nums">
            {signalCount} de {MIN_BOOKS_WITH_SIGNAL} Livros com sinal
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to="/adicionar"
              className="soft-btn-primary inline-flex items-center justify-center min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px]"
            >
              Adicionar Livro
            </Link>
            <Link
              to="/biblioteca"
              className="inline-flex items-center justify-center min-h-[44px] md:min-h-0 rounded-xl bg-[var(--soft)] text-[var(--accent-dark)] px-4 py-2.5 text-[13px] font-semibold hover:bg-[var(--soft-hover)] transition-colors"
            >
              Ir para Biblioteca
            </Link>
          </div>
        </section>
      ) : !hasCards ? (
        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
            <Compass aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
          </div>
          <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
            Pronto para descobrir novas leituras
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1.5 max-w-[48ch] leading-relaxed">
            Você já tem {signalCount} Livros com sinal na Biblioteca. Gere sua primeira leva de
            Recomendações validadas contra bases reais de livros.
          </p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-[var(--muted)]">
            <ShieldCheck aria-hidden="true" className="w-4 h-4 text-[var(--acervo-fg)]" />
            Suas Anotações, impressões pessoais e nomes de Prateleiras nunca saem da sua conta.
          </p>
          <button
            type="button"
            disabled={generating || !isOnline}
            aria-describedby={!isOnline ? 'recs-offline-banner' : undefined}
            onClick={() => void handleGenerate()}
            className="soft-btn-primary mt-5 inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[13px] cursor-pointer"
          >
            <RefreshCw aria-hidden="true" className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
            {generating ? 'Gerando Recomendações...' : 'Gerar Recomendações'}
          </button>
        </section>
      ) : (
        <div className="space-y-8">
          {cache.payload.forYou.length > 0 && (
            <section aria-labelledby="section-for-you" className="space-y-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2
                  id="section-for-you"
                  className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
                >
                  Para você
                </h2>
                <span className="text-[12px] text-[var(--muted)] tabular-nums">
                  {cache.payload.forYou.length}{' '}
                  {cache.payload.forYou.length === 1 ? 'Recomendação' : 'Recomendações'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cache.payload.forYou.map((card) => (
                  <RecommendationCardItem
                    key={card.id}
                    card={card}
                    busy={busyItemId === card.id}
                    onSaveWishlist={(item) => setEditionModal({ card: item, mode: 'wishlist' })}
                    onOpenAlreadyRead={(item) =>
                      setEditionModal({ card: item, mode: 'already_read' })
                    }
                    onDismiss={(item) => void handleDismiss(item)}
                  />
                ))}
              </div>
            </section>
          )}

          {cache.payload.becauseYouRead.map((group) => (
            <section
              key={group.anchorBookId}
              aria-labelledby={`group-${group.anchorBookId}`}
              className="space-y-3.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2
                  id={`group-${group.anchorBookId}`}
                  className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
                >
                  Porque você leu {group.anchorBookTitle}
                </h2>
                <span className="text-[12px] text-[var(--muted)] tabular-nums">
                  {group.items.length}{' '}
                  {group.items.length === 1 ? 'Recomendação' : 'Recomendações'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.items.map((card) => (
                  <RecommendationCardItem
                    key={card.id}
                    card={card}
                    busy={busyItemId === card.id}
                    onSaveWishlist={(item) => setEditionModal({ card: item, mode: 'wishlist' })}
                    onOpenAlreadyRead={(item) =>
                      setEditionModal({ card: item, mode: 'already_read' })
                    }
                    onDismiss={(item) => void handleDismiss(item)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {editionModal && (
        <Suspense fallback={null}>
          <RecommendationEditionModal
            card={editionModal.card}
            mode={editionModal.mode}
            busy={busyItemId === editionModal.card.id}
            onClose={() => setEditionModal(null)}
            onConfirmWishlist={handleConfirmWishlist}
            onConfirmAlreadyRead={handleConfirmAlreadyRead}
            onSearchByTitleAuthor={handleSearchByTitleAuthor}
          />
        </Suspense>
      )}
    </div>
  );
}
