import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { BootstrapResponse } from '@shared/books';
import {
  ensureLocalMirrorLoaded,
  getCachedSnapshotSync,
  getSyncStatus,
  subscribeSnapshot,
  subscribeSyncStatus,
  syncPendingAndRehydrate,
  type SyncStatus,
} from '../lib/offline-store';
import { useAuth } from './AuthContext';

interface SyncContextValue extends SyncStatus {
  snapshot: BootstrapResponse | null;
  syncNow: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<SyncStatus>(() => getSyncStatus());
  const [snapshot, setSnapshot] = useState<BootstrapResponse | null>(() =>
    getCachedSnapshotSync(),
  );

  useEffect(() => {
    void ensureLocalMirrorLoaded();
    const unsubStatus = subscribeSyncStatus(setStatus);
    const unsubSnapshot = subscribeSnapshot(setSnapshot);
    return () => {
      unsubStatus();
      unsubSnapshot();
    };
  }, []);

  const syncNow = useCallback(async () => {
    if (!user) return;
    await syncPendingAndRehydrate();
  }, [user]);

  const value = useMemo<SyncContextValue>(
    () => ({
      ...status,
      snapshot,
      syncNow,
    }),
    [status, snapshot, syncNow],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('useSync deve ser usado dentro de SyncProvider.');
  }
  return ctx;
}
