import type { AccountProfile } from '@shared/account';
import {
  deduplicateStrings,
  getLocalTodayIsoDate,
  normalizeProgressFromPage,
  normalizeProgressFromPercent,
  type Book,
  type BootstrapResponse,
  type CoverSource,
  type CreateBookInput,
  type DeleteBookResponse,
  type UpdateBookInput,
} from '@shared/books';
import type {
  CreateNoteInput,
  DeleteNoteResponse,
  Note,
  UpdateNoteInput,
} from '@shared/notes';
import {
  buildRecommendationKey,
  type DismissRecommendationInput,
  type DismissRecommendationResponse,
  type RecommendationsCache,
  type UpdateRecommendationItemInput,
  type UpdateRecommendationItemResponse,
} from '@shared/recommendations';
import {
  compareSeriesVolumes,
  normalizeSeriesName,
  type DismissKnownVolumeResponse,
  type RenameSeriesInput,
  type RenameSeriesResponse,
  type Series,
  type SeriesKnownVolume,
} from '@shared/series';
import {
  normalizeShelfName,
  type BookShelf,
  type CreateShelfInput,
  type DeleteShelfResponse,
  type Shelf,
  type ShelfBooksResponse,
  type UpdateShelfInput,
} from '@shared/shelves';
import { parseErrorMessage, type ApiResult } from './api';
import {
  clearOfflineDb,
  enqueueOutboxInDb,
  listOutboxFromDb,
  readSnapshotFromDb,
  removeOutboxItemFromDb,
  writeSnapshotToDb,
  type OutboxOperation,
  type OutboxOperationKind,
} from './offline-db';

export interface SyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

type SyncStatusListener = (status: SyncStatus) => void;
type SnapshotListener = (snapshot: BootstrapResponse | null) => void;

export function isAppOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

let memorySnapshot: BootstrapResponse | null = null;
let loadedFromDb = false;
let initializedListeners = false;
let activeDrainPromise: Promise<DrainResult> | null = null;
let activeRehydratePromise: Promise<ApiResult<BootstrapResponse>> | null = null;

let syncStatus: SyncStatus = {
  isOnline: isAppOnline(),
  isSyncing: false,
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

const statusListeners = new Set<SyncStatusListener>();
const snapshotListeners = new Set<SnapshotListener>();

function emitStatus(patch: Partial<SyncStatus>) {
  syncStatus = { ...syncStatus, ...patch };
  for (const listener of statusListeners) {
    listener(syncStatus);
  }
}

function emitSnapshot(snapshot: BootstrapResponse | null) {
  memorySnapshot = snapshot;
  for (const listener of snapshotListeners) {
    listener(snapshot);
  }
}

export function getSyncStatus(): SyncStatus {
  return syncStatus;
}

export function subscribeSyncStatus(listener: SyncStatusListener): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function getCachedSnapshotSync(): BootstrapResponse | null {
  return memorySnapshot;
}

export function subscribeSnapshot(listener: SnapshotListener): () => void {
  snapshotListeners.add(listener);
  return () => {
    snapshotListeners.delete(listener);
  };
}

function ensureNetworkListeners() {
  if (initializedListeners || typeof window === 'undefined') return;
  initializedListeners = true;

  window.addEventListener('online', () => {
    emitStatus({ isOnline: true, lastError: null });
    void syncPendingAndRehydrate();
  });

  window.addEventListener('offline', () => {
    emitStatus({ isOnline: false, isSyncing: false });
  });
}

export async function ensureLocalMirrorLoaded(): Promise<BootstrapResponse | null> {
  ensureNetworkListeners();
  if (loadedFromDb) {
    return memorySnapshot;
  }
  const [snapshot, outbox] = await Promise.all([readSnapshotFromDb(), listOutboxFromDb()]);
  loadedFromDb = true;
  if (snapshot) {
    emitSnapshot(snapshot);
  }
  emitStatus({
    isOnline: isAppOnline(),
    pendingCount: outbox.length,
    lastSyncedAt: snapshot?.syncedAt ?? null,
  });
  return snapshot;
}

function createEmptySnapshot(profile?: AccountProfile): BootstrapResponse {
  return {
    books: [],
    notes: [],
    shelves: [],
    bookShelves: [],
    series: [],
    seriesKnownVolumes: [],
    recommendationsCache: null,
    dismissedRecommendations: [],
    profile: profile ?? { id: '', name: '', email: '' },
    syncedAt: new Date().toISOString(),
  };
}

async function getWorkingSnapshot(): Promise<BootstrapResponse> {
  const existing = await ensureLocalMirrorLoaded();
  if (existing) {
    return existing;
  }
  return createEmptySnapshot();
}

async function persistSnapshot(next: BootstrapResponse): Promise<void> {
  emitSnapshot(next);
  await writeSnapshotToDb(next);
}

export async function updateCachedProfile(profile: AccountProfile): Promise<void> {
  const current = await ensureLocalMirrorLoaded();
  const next: BootstrapResponse = current
    ? { ...current, profile }
    : createEmptySnapshot(profile);
  await persistSnapshot(next);
}

export async function updateCachedRecommendations(
  cache: RecommendationsCache | null,
): Promise<void> {
  const current = await ensureLocalMirrorLoaded();
  if (!current) return;
  await persistSnapshot({
    ...current,
    recommendationsCache: cache,
  });
}

export async function updateCachedBook(book: Book): Promise<void> {
  const current = await ensureLocalMirrorLoaded();
  if (!current) return;
  const exists = current.books.some((item) => item.id === book.id);
  const nextBooks = exists
    ? current.books.map((item) => (item.id === book.id ? book : item))
    : [book, ...current.books];
  await persistSnapshot({
    ...current,
    books: nextBooks,
  });
}

async function updateCachedNote(note: Note): Promise<void> {
  const current = await ensureLocalMirrorLoaded();
  if (!current) return;
  await persistSnapshot({
    ...current,
    notes: current.notes.map((item) => (item.id === note.id ? note : item)),
  });
}

async function updateCachedShelf(shelf: Shelf): Promise<void> {
  const current = await ensureLocalMirrorLoaded();
  if (!current) return;
  await persistSnapshot({
    ...current,
    shelves: current.shelves
      .map((item) => (item.id === shelf.id ? shelf : item))
      .sort((a, b) => a.normalizedName.localeCompare(b.normalizedName)),
  });
}

export async function updateCachedSeriesKnownVolumes(
  seriesId: string,
  knownVolumes: SeriesKnownVolume[],
): Promise<void> {
  const current = await ensureLocalMirrorLoaded();
  if (!current) return;
  const others = current.seriesKnownVolumes.filter((item) => item.seriesId !== seriesId);
  await persistSnapshot({
    ...current,
    seriesKnownVolumes: [...others, ...knownVolumes].sort(compareSeriesVolumes),
  });
}

export async function clearLocalMirror(): Promise<void> {
  loadedFromDb = true;
  emitSnapshot(null);
  emitStatus({
    pendingCount: 0,
    isSyncing: false,
    lastSyncedAt: null,
    lastError: null,
  });
  await clearOfflineDb();
}

interface DrainResult {
  drainedCount: number;
  remainingCount: number;
  responses: Map<string, { status: number; data: unknown; error?: string }>;
  networkFailed: boolean;
  unauthorized: boolean;
}

export async function drainOutbox(): Promise<DrainResult> {
  ensureNetworkListeners();
  if (activeDrainPromise) {
    return activeDrainPromise;
  }

  const run = async (): Promise<DrainResult> => {
    const responses = new Map<string, { status: number; data: unknown; error?: string }>();
    let drainedCount = 0;
    let networkFailed = false;
    let unauthorized = false;

    while (true) {
      const queue = await listOutboxFromDb();
      if (queue.length === 0) {
        break;
      }

      if (!isAppOnline()) {
        networkFailed = true;
        emitStatus({ isOnline: false, isSyncing: false, pendingCount: queue.length });
        return {
          drainedCount,
          remainingCount: queue.length,
          responses,
          networkFailed: true,
          unauthorized: false,
        };
      }

      emitStatus({ isSyncing: true, lastError: null, pendingCount: queue.length });
      let shouldStop = false;

      for (const op of queue) {
        if (op.seq === undefined) continue;
        try {
          const headers: Record<string, string> = {};
          if (op.body !== null) {
            headers['content-type'] = 'application/json';
          }
          const res = await fetch(op.url, {
            method: op.method,
            credentials: 'include',
            headers,
            body: op.body !== null ? JSON.stringify(op.body) : undefined,
          });

          if (res.status === 401) {
            unauthorized = true;
            shouldStop = true;
            responses.set(op.opId, {
              status: 401,
              data: null,
              error: 'Sua sessão expirou. Entre novamente para sincronizar.',
            });
            emitStatus({
              isSyncing: false,
              lastError: 'Sua sessão expirou. Entre novamente para sincronizar.',
            });
            break;
          }

          if (res.status >= 500) {
            networkFailed = true;
            shouldStop = true;
            const message = await parseErrorMessage(
              res,
              'Servidor temporariamente indisponível. Tentaremos sincronizar novamente.',
            );
            responses.set(op.opId, { status: res.status, data: null, error: message });
            emitStatus({ isSyncing: false, lastError: message });
            break;
          }

          if (res.status === 404 && op.method === 'DELETE') {
            // Idempotência: recurso já foi removido no servidor
            await removeOutboxItemFromDb(op.seq);
            drainedCount += 1;
            responses.set(op.opId, { status: 200, data: { deletedId: op.entityId } });
            continue;
          }

          if (!res.ok) {
            const message = await parseErrorMessage(
              res,
              'Não foi possível sincronizar esta alteração.',
            );
            await removeOutboxItemFromDb(op.seq);
            responses.set(op.opId, { status: res.status, data: null, error: message });
            continue;
          }

          const data = (await res.json()) as unknown;
          await removeOutboxItemFromDb(op.seq);
          drainedCount += 1;
          responses.set(op.opId, { status: res.status, data });
        } catch {
          networkFailed = true;
          shouldStop = true;
          break;
        }
      }

      if (shouldStop) {
        break;
      }
    }

    const remainingQueue = await listOutboxFromDb();
    const remainingCount = remainingQueue.length;
    emitStatus({
      isOnline: isAppOnline(),
      isSyncing: false,
      pendingCount: remainingCount,
      lastSyncedAt:
        remainingCount === 0 && drainedCount > 0
          ? new Date().toISOString()
          : syncStatus.lastSyncedAt,
    });

    return {
      drainedCount,
      remainingCount,
      responses,
      networkFailed,
      unauthorized,
    };
  };

  activeDrainPromise = run().finally(() => {
    activeDrainPromise = null;
  });

  return activeDrainPromise;
}

export async function rehydrateFromServer(): Promise<ApiResult<BootstrapResponse>> {
  ensureNetworkListeners();
  if (activeRehydratePromise) {
    return activeRehydratePromise;
  }

  const run = async (): Promise<ApiResult<BootstrapResponse>> => {
    const local = await ensureLocalMirrorLoaded();

    if (!isAppOnline()) {
      emitStatus({ isOnline: false, isSyncing: false });
      if (local) {
        return { ok: true, data: local };
      }
      return {
        ok: false,
        message: 'Você está sem conexão e ainda não há dados salvos neste dispositivo.',
      };
    }

    const drain = await drainOutbox();
    if (drain.unauthorized) {
      return { ok: false, message: 'Não autenticado.' };
    }
    if (drain.remainingCount > 0) {
      // Ainda há mutações locais pendentes; preserva o espelho otimista local sem sobrescrever
      if (local) {
        return { ok: true, data: local };
      }
      return {
        ok: false,
        message: 'Não foi possível conectar ao servidor.',
      };
    }

    emitStatus({ isSyncing: true, lastError: null });
    try {
      const res = await fetch('/api/bootstrap', {
        method: 'GET',
        credentials: 'include',
      });

      if (!res.ok) {
        const message = await parseErrorMessage(res, 'Não foi possível carregar sua Biblioteca.');
        emitStatus({ isSyncing: false });
        if (res.status === 401) {
          return { ok: false, message };
        }
        if (local) {
          return { ok: true, data: local };
        }
        return { ok: false, message };
      }

      const fresh = (await res.json()) as BootstrapResponse;

      // Se novas mutações entraram na fila enquanto o GET /api/bootstrap estava em voo,
      // evita sobrescrever o espelho otimista local.
      const pendingAfterFetch = await listOutboxFromDb();
      if (pendingAfterFetch.length > 0 && memorySnapshot) {
        emitStatus({ isSyncing: false, pendingCount: pendingAfterFetch.length });
        return { ok: true, data: memorySnapshot };
      }

      await persistSnapshot(fresh);
      emitStatus({
        isOnline: isAppOnline(),
        isSyncing: false,
        pendingCount: 0,
        lastSyncedAt: fresh.syncedAt,
        lastError: null,
      });
      return { ok: true, data: fresh };
    } catch {
      emitStatus({ isOnline: isAppOnline(), isSyncing: false });
      if (local) {
        return { ok: true, data: local };
      }
      return { ok: false, message: 'Não foi possível conectar ao servidor.' };
    }
  };

  activeRehydratePromise = run().finally(() => {
    activeRehydratePromise = null;
  });

  return activeRehydratePromise;
}

export async function syncPendingAndRehydrate(): Promise<void> {
  const drain = await drainOutbox();
  if (!drain.unauthorized && drain.remainingCount === 0 && isAppOnline()) {
    await rehydrateFromServer();
  }
}

async function enqueueAndRun<T>(options: {
  kind: OutboxOperationKind;
  entityId: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  url: string;
  body: Record<string, unknown> | null;
  clientUpdatedAt: string;
  optimisticData: T;
  extractServerData: (raw: unknown) => T;
  onServerSuccess?: (serverData: T) => Promise<void>;
}): Promise<ApiResult<T>> {
  const opId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await enqueueOutboxInDb({
    opId,
    kind: options.kind,
    entityId: options.entityId,
    method: options.method,
    url: options.url,
    body: options.body,
    clientUpdatedAt: options.clientUpdatedAt,
    createdAt,
  });

  const queue = await listOutboxFromDb();
  emitStatus({ pendingCount: queue.length });

  if (!isAppOnline()) {
    emitStatus({ isOnline: false });
    return { ok: true, data: options.optimisticData };
  }

  const drain = await drainOutbox();
  const opResponse = drain.responses.get(opId);

  if (!opResponse) {
    // Ficou pendente na fila por falha de rede ou erro 5xx
    return { ok: true, data: options.optimisticData };
  }

  if (opResponse.error) {
    if (opResponse.status >= 400 && opResponse.status < 500 && opResponse.status !== 401) {
      // Erro de validação/regra de negócio: reidrata para desfazer otimismo inválido
      void rehydrateFromServer();
      return { ok: false, message: opResponse.error };
    }
    return { ok: true, data: options.optimisticData };
  }

  const serverData = options.extractServerData(opResponse.data);
  if (options.onServerSuccess) {
    await options.onServerSuccess(serverData);
  }
  return { ok: true, data: serverData };
}

function cleanupOrphanSeriesInSnapshot(
  snapshot: BootstrapResponse,
  removedSeriesId: string | null,
): BootstrapResponse {
  if (!removedSeriesId) return snapshot;
  const stillHasBooks = snapshot.books.some((book) => book.seriesId === removedSeriesId);
  if (stillHasBooks) return snapshot;
  return {
    ...snapshot,
    series: snapshot.series.filter((item) => item.id !== removedSeriesId),
    seriesKnownVolumes: snapshot.seriesKnownVolumes.filter(
      (item) => item.seriesId !== removedSeriesId,
    ),
  };
}

function resolveOptimisticSeriesLink(
  snapshot: BootstrapResponse,
  input: { seriesId?: string | null; seriesName?: string | null },
  currentSeriesId: string | null,
  nowIso: string,
): { seriesId: string | null; seriesList: Series[] } {
  if (input.seriesId !== undefined) {
    return { seriesId: input.seriesId, seriesList: snapshot.series };
  }
  if (input.seriesName !== undefined) {
    const trimmed = input.seriesName?.trim() ?? '';
    if (!trimmed) {
      return { seriesId: null, seriesList: snapshot.series };
    }
    const normalized = normalizeSeriesName(trimmed);
    const existing = snapshot.series.find((item) => item.normalizedName === normalized);
    if (existing) {
      return { seriesId: existing.id, seriesList: snapshot.series };
    }
    const created: Series = {
      id: crypto.randomUUID(),
      name: trimmed,
      normalizedName: normalized,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return {
      seriesId: created.id,
      seriesList: [...snapshot.series, created].sort((a, b) =>
        a.normalizedName.localeCompare(b.normalizedName),
      ),
    };
  }
  return { seriesId: currentSeriesId, seriesList: snapshot.series };
}

// ============================================================================
// Mutações offline-first com atualização otimista + outbox FIFO
// ============================================================================

export async function createBookOfflineFirst(input: CreateBookInput): Promise<ApiResult<Book>> {
  const snapshot = await getWorkingSnapshot();
  const id = input.id ?? crypto.randomUUID();
  const nowIso = input.updatedAt ?? new Date().toISOString();
  const nowDate = new Date(nowIso);
  const today = getLocalTodayIsoDate(nowDate);

  const ownershipStatus = input.ownershipStatus ?? 'no_acervo';
  const readingStatus = input.readingStatus ?? 'nao_iniciado';
  const totalPages = input.totalPages ?? null;
  const coverUrl = input.coverUrl ?? null;
  const coverSource: CoverSource = input.coverSource ?? (coverUrl ? 'external' : 'typographic');

  let currentPage: number | null = null;
  let progressPercent = 0;

  if (input.currentPage !== undefined && input.currentPage !== null && totalPages && totalPages > 0) {
    const normalized = normalizeProgressFromPage(input.currentPage, totalPages);
    currentPage = normalized.currentPage;
    progressPercent = normalized.progressPercent;
  } else if (input.progressPercent !== undefined) {
    const normalized = normalizeProgressFromPercent(input.progressPercent, totalPages);
    currentPage = normalized.currentPage;
    progressPercent = normalized.progressPercent;
  } else if (readingStatus === 'lido') {
    progressPercent = 100;
    currentPage = totalPages && totalPages > 0 ? totalPages : null;
  }

  const startedAt =
    input.startedAt !== undefined ? input.startedAt : readingStatus === 'lendo' ? today : null;
  const finishedAt =
    input.finishedAt !== undefined ? input.finishedAt : readingStatus === 'lido' ? today : null;

  const seriesLink = resolveOptimisticSeriesLink(snapshot, input, null, nowIso);
  const seriesId = seriesLink.seriesId;
  const seriesVolume = seriesId !== null ? (input.seriesVolume ?? null) : null;

  const optimisticBook: Book = {
    id,
    title: input.title.trim(),
    authors: deduplicateStrings(input.authors),
    isbn: input.isbn?.trim() || null,
    language: input.language?.trim() || null,
    publisher: input.publisher?.trim() || null,
    publishedYear: input.publishedYear ?? null,
    totalPages,
    synopsis: input.synopsis?.trim() || null,
    formats: Array.from(new Set(input.formats ?? [])),
    genres: deduplicateStrings(input.genres ?? []),
    seriesId,
    seriesVolume,
    coverUrl,
    coverSource,
    externalRating: input.externalRating ?? null,
    externalRatingsCount:
      input.externalRating !== undefined && input.externalRating !== null
        ? (input.externalRatingsCount ?? null)
        : null,
    externalRatingSource:
      input.externalRating !== undefined && input.externalRating !== null
        ? (input.externalRatingSource ?? null)
        : null,
    ownershipStatus,
    readingStatus,
    currentPage,
    progressPercent,
    startedAt,
    finishedAt,
    ratingHalfStars: input.ratingHalfStars ?? null,
    impressionText: input.impressionText?.trim() || null,
    isFavorite: input.isFavorite ?? false,
    abandonmentReason: input.abandonmentReason ?? null,
    abandonmentNote: input.abandonmentNote?.trim() || null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const shelfIds = Array.from(new Set(input.shelfIds ?? []));
  const nextBookShelves: BookShelf[] = [
    ...shelfIds.map((shelfId) => ({ bookId: id, shelfId, addedAt: nowIso })),
    ...snapshot.bookShelves.filter((link) => link.bookId !== id),
  ];

  const nextKnownVolumes: SeriesKnownVolume[] =
    seriesId && input.seriesKnownVolumes && input.seriesKnownVolumes.length > 0
      ? [
          ...snapshot.seriesKnownVolumes,
          ...input.seriesKnownVolumes.map((vol) => ({
            id: crypto.randomUUID(),
            seriesId,
            title: vol.title,
            authors: vol.authors ?? optimisticBook.authors,
            volumeNumber: vol.volumeNumber ?? null,
            isbn: vol.isbn ?? null,
            coverUrl: vol.coverUrl ?? null,
            externalRating: vol.externalRating ?? null,
            externalRatingsCount:
              vol.externalRating !== undefined && vol.externalRating !== null
                ? (vol.externalRatingsCount ?? null)
                : null,
            externalRatingSource:
              vol.externalRating !== undefined && vol.externalRating !== null
                ? (vol.externalRatingSource ?? null)
                : null,
            dismissed: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          })),
        ].sort(compareSeriesVolumes)
      : snapshot.seriesKnownVolumes;

  await persistSnapshot({
    ...snapshot,
    books: [optimisticBook, ...snapshot.books.filter((item) => item.id !== id)],
    bookShelves: nextBookShelves,
    series: seriesLink.seriesList,
    seriesKnownVolumes: nextKnownVolumes,
  });

  const payload: CreateBookInput = {
    ...input,
    id,
    updatedAt: nowIso,
  };

  return enqueueAndRun<Book>({
    kind: 'book.create',
    entityId: id,
    method: 'POST',
    url: '/api/books',
    body: payload as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData: optimisticBook,
    extractServerData: (raw) => (raw as { book: Book }).book,
    onServerSuccess: async (serverBook) => {
      await updateCachedBook(serverBook);
    },
  });
}

export async function updateBookOfflineFirst(
  id: string,
  input: UpdateBookInput,
): Promise<ApiResult<Book>> {
  const snapshot = await getWorkingSnapshot();
  const existing = snapshot.books.find((item) => item.id === id);
  const nowIso = input.updatedAt ?? new Date().toISOString();
  const nowDate = new Date(nowIso);
  const today = getLocalTodayIsoDate(nowDate);

  const seriesLink = resolveOptimisticSeriesLink(
    snapshot,
    input,
    existing?.seriesId ?? null,
    nowIso,
  );
  const nextSeriesId = seriesLink.seriesId;

  const baseBook: Book = existing ?? {
    id,
    title: input.title?.trim() ?? '',
    authors: input.authors ? deduplicateStrings(input.authors) : [],
    isbn: null,
    language: null,
    publisher: null,
    publishedYear: null,
    totalPages: null,
    synopsis: null,
    formats: [],
    genres: [],
    seriesId: null,
    seriesVolume: null,
    coverUrl: null,
    coverSource: 'typographic',
    externalRating: null,
    externalRatingsCount: null,
    externalRatingSource: null,
    ownershipStatus: 'no_acervo',
    readingStatus: 'nao_iniciado',
    currentPage: null,
    progressPercent: 0,
    startedAt: null,
    finishedAt: null,
    ratingHalfStars: null,
    impressionText: null,
    isFavorite: false,
    abandonmentReason: null,
    abandonmentNote: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextBook: Book = {
    ...baseBook,
    updatedAt: nowIso,
  };

  if (input.title !== undefined) nextBook.title = input.title.trim();
  if (input.authors !== undefined) nextBook.authors = deduplicateStrings(input.authors);
  if (input.ownershipStatus !== undefined) nextBook.ownershipStatus = input.ownershipStatus;
  if (input.readingStatus !== undefined) nextBook.readingStatus = input.readingStatus;
  if (input.formats !== undefined) nextBook.formats = Array.from(new Set(input.formats));
  if (input.genres !== undefined) nextBook.genres = deduplicateStrings(input.genres);
  if (input.isbn !== undefined) nextBook.isbn = input.isbn?.trim() || null;
  if (input.language !== undefined) nextBook.language = input.language?.trim() || null;
  if (input.publisher !== undefined) nextBook.publisher = input.publisher?.trim() || null;
  if (input.publishedYear !== undefined) nextBook.publishedYear = input.publishedYear;
  if (input.totalPages !== undefined) nextBook.totalPages = input.totalPages;
  if (input.synopsis !== undefined) nextBook.synopsis = input.synopsis?.trim() || null;
  if (input.coverUrl !== undefined) {
    nextBook.coverUrl = input.coverUrl;
    if (input.coverSource === undefined) {
      nextBook.coverSource = input.coverUrl === null ? 'typographic' : 'external';
    }
  }
  if (input.coverSource !== undefined) nextBook.coverSource = input.coverSource;
  if (input.externalRating !== undefined) {
    nextBook.externalRating = input.externalRating;
    if (input.externalRating === null) {
      nextBook.externalRatingsCount = null;
      nextBook.externalRatingSource = null;
    }
  }
  if (input.externalRatingsCount !== undefined) {
    nextBook.externalRatingsCount =
      nextBook.externalRating !== null ? input.externalRatingsCount : null;
  }
  if (input.externalRatingSource !== undefined) {
    nextBook.externalRatingSource =
      nextBook.externalRating !== null ? input.externalRatingSource : null;
  }
  if (input.startedAt !== undefined) nextBook.startedAt = input.startedAt;
  if (input.finishedAt !== undefined) nextBook.finishedAt = input.finishedAt;
  if (input.ratingHalfStars !== undefined) nextBook.ratingHalfStars = input.ratingHalfStars;
  if (input.impressionText !== undefined) {
    nextBook.impressionText = input.impressionText?.trim() || null;
  }
  if (input.isFavorite !== undefined) nextBook.isFavorite = input.isFavorite;
  if (input.abandonmentReason !== undefined) nextBook.abandonmentReason = input.abandonmentReason;
  if (input.abandonmentNote !== undefined) {
    nextBook.abandonmentNote = input.abandonmentNote?.trim() || null;
  }

  const effectiveTotalPages = nextBook.totalPages;
  const hasExplicitProgress =
    input.currentPage !== undefined || input.progressPercent !== undefined;
  const statusChanged =
    input.readingStatus !== undefined && input.readingStatus !== baseBook.readingStatus;

  if (statusChanged) {
    if (baseBook.readingStatus === 'abandonado') {
      nextBook.abandonmentReason = null;
      nextBook.abandonmentNote = null;
    }
    if (input.readingStatus === 'lendo') {
      if (input.startedAt === undefined && baseBook.startedAt === null) {
        nextBook.startedAt = today;
      }
      if (baseBook.readingStatus === 'lido' && !hasExplicitProgress) {
        nextBook.progressPercent = 0;
        nextBook.currentPage = effectiveTotalPages && effectiveTotalPages > 0 ? 0 : null;
      }
    } else if (input.readingStatus === 'lido') {
      if (input.finishedAt === undefined && baseBook.finishedAt === null) {
        nextBook.finishedAt = today;
      }
      if (!hasExplicitProgress) {
        nextBook.progressPercent = 100;
        nextBook.currentPage =
          effectiveTotalPages && effectiveTotalPages > 0 ? effectiveTotalPages : null;
      }
    } else if (input.readingStatus === 'abandonado') {
      nextBook.isFavorite = false;
    } else if (input.readingStatus === 'nao_iniciado') {
      nextBook.progressPercent = 0;
      nextBook.currentPage = null;
      nextBook.ratingHalfStars = null;
      nextBook.impressionText = null;
      nextBook.isFavorite = false;
      nextBook.abandonmentReason = null;
      nextBook.abandonmentNote = null;
    }
  }

  if (nextBook.readingStatus !== 'nao_iniciado') {
    if (
      input.currentPage !== undefined &&
      input.currentPage !== null &&
      effectiveTotalPages &&
      effectiveTotalPages > 0
    ) {
      const normalized = normalizeProgressFromPage(input.currentPage, effectiveTotalPages);
      nextBook.currentPage = normalized.currentPage;
      nextBook.progressPercent = normalized.progressPercent;
    } else if (input.progressPercent !== undefined) {
      const normalized = normalizeProgressFromPercent(input.progressPercent, effectiveTotalPages);
      nextBook.currentPage = normalized.currentPage;
      nextBook.progressPercent = normalized.progressPercent;
    } else if (input.currentPage === null) {
      nextBook.currentPage = null;
      if (effectiveTotalPages && effectiveTotalPages > 0) {
        nextBook.progressPercent = 0;
      }
    } else if (input.totalPages !== undefined) {
      if (!effectiveTotalPages || effectiveTotalPages <= 0) {
        nextBook.currentPage = null;
      } else if (baseBook.progressPercent > 0 || baseBook.currentPage !== null) {
        const normalized = normalizeProgressFromPercent(
          baseBook.progressPercent,
          effectiveTotalPages,
        );
        nextBook.currentPage = normalized.currentPage;
        nextBook.progressPercent = normalized.progressPercent;
      }
    }
  }

  if (nextSeriesId !== baseBook.seriesId) {
    nextBook.seriesId = nextSeriesId;
    if (nextSeriesId === null) {
      nextBook.seriesVolume = null;
    }
  }
  if (input.seriesVolume !== undefined && nextSeriesId !== null) {
    nextBook.seriesVolume = input.seriesVolume;
  }

  let nextBookShelves = snapshot.bookShelves;
  if (input.shelfIds !== undefined) {
    const uniqueShelfIds = Array.from(new Set(input.shelfIds));
    nextBookShelves = [
      ...uniqueShelfIds.map((shelfId) => ({ bookId: id, shelfId, addedAt: nowIso })),
      ...snapshot.bookShelves.filter((link) => link.bookId !== id),
    ];
  }

  let nextSnapshot: BootstrapResponse = {
    ...snapshot,
    books: existing
      ? snapshot.books.map((item) => (item.id === id ? nextBook : item))
      : [nextBook, ...snapshot.books],
    bookShelves: nextBookShelves,
    series: seriesLink.seriesList,
  };

  if (baseBook.seriesId && baseBook.seriesId !== nextSeriesId) {
    nextSnapshot = cleanupOrphanSeriesInSnapshot(nextSnapshot, baseBook.seriesId);
  }

  await persistSnapshot(nextSnapshot);

  const payload: UpdateBookInput = {
    ...input,
    updatedAt: nowIso,
  };

  return enqueueAndRun<Book>({
    kind: 'book.update',
    entityId: id,
    method: 'PATCH',
    url: `/api/books/${encodeURIComponent(id)}`,
    body: payload as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData: nextBook,
    extractServerData: (raw) => (raw as { book: Book }).book,
    onServerSuccess: async (serverBook) => {
      await updateCachedBook(serverBook);
    },
  });
}

export async function deleteBookOfflineFirst(id: string): Promise<ApiResult<DeleteBookResponse>> {
  const snapshot = await getWorkingSnapshot();
  const existing = snapshot.books.find((item) => item.id === id) ?? null;
  const nowIso = new Date().toISOString();

  let nextSnapshot: BootstrapResponse = {
    ...snapshot,
    books: snapshot.books.filter((item) => item.id !== id),
    notes: snapshot.notes.filter((note) => note.bookId !== id),
    bookShelves: snapshot.bookShelves.filter((link) => link.bookId !== id),
  };
  nextSnapshot = cleanupOrphanSeriesInSnapshot(nextSnapshot, existing?.seriesId ?? null);
  await persistSnapshot(nextSnapshot);

  return enqueueAndRun<DeleteBookResponse>({
    kind: 'book.delete',
    entityId: id,
    method: 'DELETE',
    url: `/api/books/${encodeURIComponent(id)}`,
    body: null,
    clientUpdatedAt: nowIso,
    optimisticData: { deletedId: id },
    extractServerData: (raw) => raw as DeleteBookResponse,
  });
}

export async function createBookNoteOfflineFirst(
  bookId: string,
  input: CreateNoteInput,
): Promise<ApiResult<Note>> {
  const snapshot = await getWorkingSnapshot();
  const id = input.id ?? crypto.randomUUID();
  const nowIso = input.updatedAt ?? new Date().toISOString();
  const createdAt = input.createdAt ?? nowIso;

  const optimisticNote: Note = {
    id,
    bookId,
    type: input.type ?? 'pensamento',
    content: input.content.trim(),
    progressRefPage: input.progressRefPage ?? null,
    progressRefPercent: input.progressRefPercent ?? null,
    createdAt,
    updatedAt: nowIso,
  };

  await persistSnapshot({
    ...snapshot,
    notes: [optimisticNote, ...snapshot.notes.filter((item) => item.id !== id)],
  });

  const payload: CreateNoteInput = {
    ...input,
    id,
    createdAt,
    updatedAt: nowIso,
  };

  return enqueueAndRun<Note>({
    kind: 'note.create',
    entityId: id,
    method: 'POST',
    url: `/api/books/${encodeURIComponent(bookId)}/notes`,
    body: payload as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData: optimisticNote,
    extractServerData: (raw) => (raw as { note: Note }).note,
    onServerSuccess: updateCachedNote,
  });
}

export async function updateNoteOfflineFirst(
  id: string,
  input: UpdateNoteInput,
): Promise<ApiResult<Note>> {
  const snapshot = await getWorkingSnapshot();
  const existing = snapshot.notes.find((item) => item.id === id);
  const nowIso = input.updatedAt ?? new Date().toISOString();

  const optimisticNote: Note = {
    id,
    bookId: existing?.bookId ?? '',
    type: input.type ?? existing?.type ?? 'pensamento',
    content: input.content !== undefined ? input.content.trim() : (existing?.content ?? ''),
    progressRefPage:
      input.progressRefPage !== undefined
        ? input.progressRefPage
        : input.progressRefPercent !== undefined && input.progressRefPercent !== null
          ? null
          : (existing?.progressRefPage ?? null),
    progressRefPercent:
      input.progressRefPercent !== undefined
        ? input.progressRefPercent
        : input.progressRefPage !== undefined && input.progressRefPage !== null
          ? null
          : (existing?.progressRefPercent ?? null),
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  await persistSnapshot({
    ...snapshot,
    notes: existing
      ? snapshot.notes.map((item) => (item.id === id ? optimisticNote : item))
      : [optimisticNote, ...snapshot.notes],
  });

  const payload: UpdateNoteInput = {
    ...input,
    updatedAt: nowIso,
  };

  return enqueueAndRun<Note>({
    kind: 'note.update',
    entityId: id,
    method: 'PATCH',
    url: `/api/notes/${encodeURIComponent(id)}`,
    body: payload as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData: optimisticNote,
    extractServerData: (raw) => (raw as { note: Note }).note,
    onServerSuccess: updateCachedNote,
  });
}

export async function deleteNoteOfflineFirst(id: string): Promise<ApiResult<DeleteNoteResponse>> {
  const snapshot = await getWorkingSnapshot();
  const nowIso = new Date().toISOString();

  await persistSnapshot({
    ...snapshot,
    notes: snapshot.notes.filter((item) => item.id !== id),
  });

  return enqueueAndRun<DeleteNoteResponse>({
    kind: 'note.delete',
    entityId: id,
    method: 'DELETE',
    url: `/api/notes/${encodeURIComponent(id)}`,
    body: null,
    clientUpdatedAt: nowIso,
    optimisticData: { deletedId: id },
    extractServerData: (raw) => raw as DeleteNoteResponse,
  });
}

export async function createShelfOfflineFirst(input: CreateShelfInput): Promise<ApiResult<Shelf>> {
  const snapshot = await getWorkingSnapshot();
  const trimmedName = input.name.trim();
  const normalizedName = normalizeShelfName(trimmedName);

  if (snapshot.shelves.some((item) => item.normalizedName === normalizedName)) {
    return { ok: false, message: 'Já existe uma Prateleira com esse nome.' };
  }

  const id = input.id ?? crypto.randomUUID();
  const nowIso = input.updatedAt ?? new Date().toISOString();

  const optimisticShelf: Shelf = {
    id,
    name: trimmedName,
    normalizedName,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await persistSnapshot({
    ...snapshot,
    shelves: [...snapshot.shelves, optimisticShelf].sort((a, b) =>
      a.normalizedName.localeCompare(b.normalizedName),
    ),
  });

  const payload: CreateShelfInput = {
    ...input,
    id,
    name: trimmedName,
    updatedAt: nowIso,
  };

  return enqueueAndRun<Shelf>({
    kind: 'shelf.create',
    entityId: id,
    method: 'POST',
    url: '/api/shelves',
    body: payload as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData: optimisticShelf,
    extractServerData: (raw) => (raw as { shelf: Shelf }).shelf,
    onServerSuccess: updateCachedShelf,
  });
}

export async function updateShelfOfflineFirst(
  id: string,
  input: UpdateShelfInput,
): Promise<ApiResult<Shelf>> {
  const snapshot = await getWorkingSnapshot();
  const trimmedName = input.name.trim();
  const normalizedName = normalizeShelfName(trimmedName);

  if (
    snapshot.shelves.some((item) => item.id !== id && item.normalizedName === normalizedName)
  ) {
    return { ok: false, message: 'Já existe uma Prateleira com esse nome.' };
  }

  const existing = snapshot.shelves.find((item) => item.id === id);
  const nowIso = input.updatedAt ?? new Date().toISOString();

  const optimisticShelf: Shelf = {
    id,
    name: trimmedName,
    normalizedName,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  await persistSnapshot({
    ...snapshot,
    shelves: snapshot.shelves
      .map((item) => (item.id === id ? optimisticShelf : item))
      .sort((a, b) => a.normalizedName.localeCompare(b.normalizedName)),
  });

  const payload: UpdateShelfInput = {
    ...input,
    name: trimmedName,
    updatedAt: nowIso,
  };

  return enqueueAndRun<Shelf>({
    kind: 'shelf.update',
    entityId: id,
    method: 'PATCH',
    url: `/api/shelves/${encodeURIComponent(id)}`,
    body: payload as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData: optimisticShelf,
    extractServerData: (raw) => (raw as { shelf: Shelf }).shelf,
    onServerSuccess: updateCachedShelf,
  });
}

export async function deleteShelfOfflineFirst(id: string): Promise<ApiResult<DeleteShelfResponse>> {
  const snapshot = await getWorkingSnapshot();
  const nowIso = new Date().toISOString();

  await persistSnapshot({
    ...snapshot,
    shelves: snapshot.shelves.filter((item) => item.id !== id),
    bookShelves: snapshot.bookShelves.filter((link) => link.shelfId !== id),
  });

  return enqueueAndRun<DeleteShelfResponse>({
    kind: 'shelf.delete',
    entityId: id,
    method: 'DELETE',
    url: `/api/shelves/${encodeURIComponent(id)}`,
    body: null,
    clientUpdatedAt: nowIso,
    optimisticData: { deletedId: id },
    extractServerData: (raw) => raw as DeleteShelfResponse,
  });
}

export async function setShelfBooksOfflineFirst(
  shelfId: string,
  bookIds: string[],
): Promise<ApiResult<ShelfBooksResponse>> {
  const snapshot = await getWorkingSnapshot();
  const nowIso = new Date().toISOString();
  const uniqueBookIds = Array.from(new Set(bookIds));

  const newLinks: BookShelf[] = uniqueBookIds.map((bookId) => ({
    bookId,
    shelfId,
    addedAt: nowIso,
  }));

  await persistSnapshot({
    ...snapshot,
    bookShelves: [
      ...newLinks,
      ...snapshot.bookShelves.filter((link) => link.shelfId !== shelfId),
    ],
    shelves: snapshot.shelves.map((shelf) =>
      shelf.id === shelfId ? { ...shelf, updatedAt: nowIso } : shelf,
    ),
  });

  return enqueueAndRun<ShelfBooksResponse>({
    kind: 'shelf.setBooks',
    entityId: shelfId,
    method: 'PUT',
    url: `/api/shelves/${encodeURIComponent(shelfId)}/books`,
    body: { bookIds: uniqueBookIds, updatedAt: nowIso },
    clientUpdatedAt: nowIso,
    optimisticData: { shelfId, bookShelves: newLinks },
    extractServerData: (raw) => raw as ShelfBooksResponse,
    onServerSuccess: async (serverData) => {
      const latest = await ensureLocalMirrorLoaded();
      if (!latest) return;
      await persistSnapshot({
        ...latest,
        bookShelves: [
          ...serverData.bookShelves,
          ...latest.bookShelves.filter((link) => link.shelfId !== shelfId),
        ],
      });
    },
  });
}

export async function renameSeriesOfflineFirst(
  id: string,
  input: RenameSeriesInput,
): Promise<ApiResult<RenameSeriesResponse>> {
  const snapshot = await getWorkingSnapshot();
  const trimmedName = input.name.trim();
  const normalizedName = normalizeSeriesName(trimmedName);
  const nowIso = input.updatedAt ?? new Date().toISOString();
  const existing = snapshot.series.find((item) => item.id === id);
  const target = snapshot.series.find(
    (item) => item.id !== id && item.normalizedName === normalizedName,
  );

  let optimisticResponse: RenameSeriesResponse;
  if (target) {
    const movedBookIds = snapshot.books
      .filter((book) => book.seriesId === id)
      .map((book) => book.id);
    const updatedTarget: Series = { ...target, name: trimmedName, updatedAt: nowIso };
    await persistSnapshot({
      ...snapshot,
      books: snapshot.books.map((book) =>
        book.seriesId === id ? { ...book, seriesId: target.id, updatedAt: nowIso } : book,
      ),
      series: snapshot.series
        .filter((item) => item.id !== id)
        .map((item) => (item.id === target.id ? updatedTarget : item)),
      seriesKnownVolumes: snapshot.seriesKnownVolumes.map((vol) =>
        vol.seriesId === id ? { ...vol, seriesId: target.id, updatedAt: nowIso } : vol,
      ),
    });
    optimisticResponse = {
      series: updatedTarget,
      mergedFromId: id,
      movedBookIds,
    };
  } else {
    const updatedSeries: Series = {
      id,
      name: trimmedName,
      normalizedName,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    await persistSnapshot({
      ...snapshot,
      series: snapshot.series
        .map((item) => (item.id === id ? updatedSeries : item))
        .sort((a, b) => a.normalizedName.localeCompare(b.normalizedName)),
    });
    optimisticResponse = {
      series: updatedSeries,
      mergedFromId: null,
      movedBookIds: [],
    };
  }

  return enqueueAndRun<RenameSeriesResponse>({
    kind: 'series.rename',
    entityId: id,
    method: 'PATCH',
    url: `/api/series/${encodeURIComponent(id)}`,
    body: { name: trimmedName, updatedAt: nowIso },
    clientUpdatedAt: nowIso,
    optimisticData: optimisticResponse,
    extractServerData: (raw) => raw as RenameSeriesResponse,
  });
}

export async function dismissSeriesKnownVolumeOfflineFirst(
  seriesId: string,
  volumeId: string,
): Promise<ApiResult<DismissKnownVolumeResponse>> {
  const snapshot = await getWorkingSnapshot();
  const nowIso = new Date().toISOString();
  const existingVol = snapshot.seriesKnownVolumes.find((vol) => vol.id === volumeId);
  const optimisticVolume: SeriesKnownVolume = existingVol
    ? { ...existingVol, dismissed: true, updatedAt: nowIso }
    : {
        id: volumeId,
        seriesId,
        title: '',
        authors: [],
        volumeNumber: null,
        isbn: null,
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
        externalRatingSource: null,
        dismissed: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  await persistSnapshot({
    ...snapshot,
    seriesKnownVolumes: snapshot.seriesKnownVolumes.map((vol) =>
      vol.id === volumeId ? optimisticVolume : vol,
    ),
  });

  return enqueueAndRun<DismissKnownVolumeResponse>({
    kind: 'series.dismissKnownVolume',
    entityId: volumeId,
    method: 'DELETE',
    url: `/api/series/${encodeURIComponent(seriesId)}/known-volumes/${encodeURIComponent(volumeId)}`,
    body: null,
    clientUpdatedAt: nowIso,
    optimisticData: { dismissedId: volumeId, volume: optimisticVolume },
    extractServerData: (raw) => raw as DismissKnownVolumeResponse,
  });
}

export async function updateRecommendationItemOfflineFirst(
  itemId: string,
  input: UpdateRecommendationItemInput,
): Promise<ApiResult<UpdateRecommendationItemResponse>> {
  const snapshot = await getWorkingSnapshot();
  const nowIso = new Date().toISOString();
  const currentCache = snapshot.recommendationsCache;

  let updatedCard: UpdateRecommendationItemResponse['item'] | null = null;
  let nextCache: RecommendationsCache | null = currentCache;

  if (currentCache) {
    const updateCard = (
      card: RecommendationsCache['payload']['forYou'][number],
    ): RecommendationsCache['payload']['forYou'][number] => {
      if (card.id !== itemId) return card;
      const next = {
        ...card,
        status: input.status,
        savedBookId: input.savedBookId !== undefined ? input.savedBookId : card.savedBookId,
      };
      updatedCard = next;
      return next;
    };

    nextCache = {
      ...currentCache,
      payload: {
        forYou: currentCache.payload.forYou.map(updateCard),
        becauseYouRead: currentCache.payload.becauseYouRead.map((group) => ({
          ...group,
          items: group.items.map(updateCard),
        })),
      },
    };

    await persistSnapshot({
      ...snapshot,
      recommendationsCache: nextCache,
    });
  }

  const optimisticData: UpdateRecommendationItemResponse = {
    item: updatedCard ?? {
      id: itemId,
      title: '',
      authors: [],
      isbn: null,
      language: null,
      publisher: null,
      publishedYear: null,
      totalPages: null,
      synopsis: null,
      genres: [],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
      externalRatingSource: null,
      reason: '',
      status: input.status,
      savedBookId: input.savedBookId ?? null,
    },
    cache: nextCache ?? {
      id: '',
      generatedAt: nowIso,
      payload: { forYou: [], becauseYouRead: [] },
      librarySnapshotCount: snapshot.books.length,
    },
  };

  return enqueueAndRun<UpdateRecommendationItemResponse>({
    kind: 'recommendation.updateItem',
    entityId: itemId,
    method: 'PATCH',
    url: `/api/recommendations/items/${encodeURIComponent(itemId)}`,
    body: input as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData,
    extractServerData: (raw) => raw as UpdateRecommendationItemResponse,
    onServerSuccess: async (serverData) => {
      await updateCachedRecommendations(serverData.cache);
    },
  });
}

export async function dismissRecommendationOfflineFirst(
  input: DismissRecommendationInput,
): Promise<ApiResult<DismissRecommendationResponse>> {
  const snapshot = await getWorkingSnapshot();
  const nowIso = new Date().toISOString();
  const normalizedKey = buildRecommendationKey(input.title, input.authors);

  const optimisticDismissed = {
    id: crypto.randomUUID(),
    normalizedKey,
    title: input.title,
    authors: input.authors,
    isbn: input.isbn ?? null,
    dismissedAt: nowIso,
  };

  let nextCache = snapshot.recommendationsCache;
  if (nextCache) {
    const keepCard = (card: RecommendationsCache['payload']['forYou'][number]) => {
      if (input.itemId && card.id === input.itemId) return false;
      return buildRecommendationKey(card.title, card.authors) !== normalizedKey;
    };
    nextCache = {
      ...nextCache,
      payload: {
        forYou: nextCache.payload.forYou.filter(keepCard),
        becauseYouRead: nextCache.payload.becauseYouRead
          .map((group) => ({ ...group, items: group.items.filter(keepCard) }))
          .filter((group) => group.items.length > 0),
      },
    };
  }

  await persistSnapshot({
    ...snapshot,
    recommendationsCache: nextCache,
    dismissedRecommendations: [optimisticDismissed, ...snapshot.dismissedRecommendations],
  });

  return enqueueAndRun<DismissRecommendationResponse>({
    kind: 'recommendation.dismiss',
    entityId: input.itemId ?? normalizedKey,
    method: 'POST',
    url: '/api/recommendations/dismiss',
    body: input as Record<string, unknown>,
    clientUpdatedAt: nowIso,
    optimisticData: {
      dismissed: optimisticDismissed,
      cache: nextCache,
    },
    extractServerData: (raw) => raw as DismissRecommendationResponse,
    onServerSuccess: async (serverData) => {
      await updateCachedRecommendations(serverData.cache);
    },
  });
}
