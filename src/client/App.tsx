import { Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SyncProvider } from './context/SyncContext';

const AddBookPage = lazy(() =>
  import('./pages/AddBookPage').then((m) => ({ default: m.AddBookPage })),
);
const BookDetailPage = lazy(() =>
  import('./pages/BookDetailPage').then((m) => ({ default: m.BookDetailPage })),
);
const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage })),
);
const LibraryPage = lazy(() =>
  import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage })),
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RecommendationsPage = lazy(() =>
  import('./pages/RecommendationsPage').then((m) => ({ default: m.RecommendationsPage })),
);
const SeriesDetailPage = lazy(() =>
  import('./pages/SeriesDetailPage').then((m) => ({ default: m.SeriesDetailPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const ShelfDetailPage = lazy(() =>
  import('./pages/ShelfDetailPage').then((m) => ({ default: m.ShelfDetailPage })),
);

function FullScreenFallback() {
  return (
    <div className="min-h-screen grid place-items-center bg-[var(--bg)] text-[var(--muted)] text-sm">
      Carregando...
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <FullScreenFallback />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <SyncProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/login"
              element={
                <Suspense fallback={<FullScreenFallback />}>
                  <LoginPage />
                </Suspense>
              }
            />
            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route path="/" element={<HomePage />} />
              <Route path="/biblioteca" element={<LibraryPage />} />
              <Route path="/biblioteca/prateleiras/:id" element={<ShelfDetailPage />} />
              <Route path="/biblioteca/series/:id" element={<SeriesDetailPage />} />
              <Route path="/livros/:id" element={<BookDetailPage />} />
              <Route path="/recomendacoes" element={<RecommendationsPage />} />
              <Route path="/adicionar" element={<AddBookPage />} />
              <Route path="/configuracoes" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </SyncProvider>
    </AuthProvider>
  );
}
