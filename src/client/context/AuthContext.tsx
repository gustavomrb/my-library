import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AccountProfile } from '@shared/account';
import {
  fetchCurrentProfile,
  signInWithEmail,
  signOutAccount,
  updateAccountName,
  type ApiResult,
} from '../lib/api';

interface AuthContextValue {
  user: AccountProfile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<ApiResult<AccountProfile>>;
  updateName: (name: string) => Promise<ApiResult<AccountProfile>>;
  signOut: () => Promise<ApiResult>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const profile = await fetchCurrentProfile();
      setUser(profile);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await signInWithEmail(email, password);
    if (result.ok) {
      setUser(result.data);
    }
    return result;
  }, []);

  const updateName = useCallback(async (name: string) => {
    const result = await updateAccountName(name);
    if (result.ok) {
      setUser(result.data);
    }
    return result;
  }, []);

  const signOut = useCallback(async () => {
    const result = await signOutAccount();
    if (result.ok) {
      setUser(null);
    }
    return result;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      signIn,
      updateName,
      signOut,
      refresh,
    }),
    [user, loading, signIn, updateName, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  }
  return ctx;
}
