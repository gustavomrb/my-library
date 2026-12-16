import type { BootstrapResponse } from '@shared/books';

const DB_NAME = 'biblioteca-pessoal-offline';
const DB_VERSION = 1;
const SNAPSHOT_STORE = 'snapshot';
const SNAPSHOT_KEY = 'bootstrap';
const OUTBOX_STORE = 'outbox';

export type OutboxOperationKind =
  | 'book.create'
  | 'book.update'
  | 'book.delete'
  | 'note.create'
  | 'note.update'
  | 'note.delete'
  | 'shelf.create'
  | 'shelf.update'
  | 'shelf.delete'
  | 'shelf.setBooks'
  | 'series.rename'
  | 'series.dismissKnownVolume'
  | 'recommendation.updateItem'
  | 'recommendation.dismiss';

export interface OutboxOperation {
  seq?: number;
  opId: string;
  kind: OutboxOperationKind;
  entityId: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  url: string;
  body: Record<string, unknown> | null;
  clientUpdatedAt: string;
  createdAt: string;
}

interface SnapshotRecord {
  key: string;
  data: BootstrapResponse;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let fallbackSnapshot: BootstrapResponse | null = null;
let fallbackOutbox: OutboxOperation[] = [];
let fallbackSeq = 1;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) {
    return Promise.resolve(null);
  }
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
          db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
          db.createObjectStore(OUTBOX_STORE, { keyPath: 'seq', autoIncrement: true });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Erro ao acessar o IndexedDB.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Erro na transação do IndexedDB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transação do IndexedDB abortada.'));
  });
}

export async function readSnapshotFromDb(): Promise<BootstrapResponse | null> {
  const db = await openOfflineDb();
  if (!db) {
    return fallbackSnapshot;
  }

  try {
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const store = tx.objectStore(SNAPSHOT_STORE);
    const record = (await requestToPromise(store.get(SNAPSHOT_KEY))) as SnapshotRecord | undefined;
    return record?.data ?? null;
  } catch {
    return fallbackSnapshot;
  }
}

export async function writeSnapshotToDb(snapshot: BootstrapResponse): Promise<void> {
  fallbackSnapshot = snapshot;
  const db = await openOfflineDb();
  if (!db) return;

  try {
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    const store = tx.objectStore(SNAPSHOT_STORE);
    store.put({ key: SNAPSHOT_KEY, data: snapshot } satisfies SnapshotRecord);
    await transactionDone(tx);
  } catch {
    // Mantém fallback em memória se o navegador bloquear IndexedDB
  }
}

export async function listOutboxFromDb(): Promise<OutboxOperation[]> {
  const db = await openOfflineDb();
  if (!db) {
    return [...fallbackOutbox];
  }

  try {
    const tx = db.transaction(OUTBOX_STORE, 'readonly');
    const store = tx.objectStore(OUTBOX_STORE);
    const items = (await requestToPromise(store.getAll())) as OutboxOperation[];
    return items.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  } catch {
    return [...fallbackOutbox];
  }
}

function pushFallbackOutbox(op: Omit<OutboxOperation, 'seq'>): OutboxOperation {
  const saved: OutboxOperation = { ...op, seq: fallbackSeq++ };
  fallbackOutbox.push(saved);
  return saved;
}

export async function enqueueOutboxInDb(
  op: Omit<OutboxOperation, 'seq'>,
): Promise<OutboxOperation> {
  const db = await openOfflineDb();
  if (!db) {
    return pushFallbackOutbox(op);
  }

  try {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    const seq = (await requestToPromise(store.add(op))) as number;
    await transactionDone(tx);
    return { ...op, seq };
  } catch {
    return pushFallbackOutbox(op);
  }
}

export async function removeOutboxItemFromDb(seq: number): Promise<void> {
  fallbackOutbox = fallbackOutbox.filter((item) => item.seq !== seq);
  const db = await openOfflineDb();
  if (!db) return;

  try {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    const store = tx.objectStore(OUTBOX_STORE);
    store.delete(seq);
    await transactionDone(tx);
  } catch {
    // Ignora se já removido
  }
}

export async function clearOfflineDb(): Promise<void> {
  fallbackSnapshot = null;
  fallbackOutbox = [];
  const db = await openOfflineDb();
  if (!db) return;

  try {
    const tx = db.transaction([SNAPSHOT_STORE, OUTBOX_STORE], 'readwrite');
    tx.objectStore(SNAPSHOT_STORE).clear();
    tx.objectStore(OUTBOX_STORE).clear();
    await transactionDone(tx);
  } catch {
    // Ignora falhas de limpeza
  }
}
