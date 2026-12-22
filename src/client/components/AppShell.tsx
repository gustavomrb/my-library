import {
  BookMarked,
  BookOpen,
  CloudOff,
  Compass,
  Home,
  Plus,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useSync } from '../context/SyncContext';

const NAV_ITEMS = [
  { to: '/', label: 'Início', icon: Home, end: true },
  { to: '/biblioteca', label: 'Biblioteca', icon: BookMarked, end: false },
  { to: '/recomendacoes', label: 'Recomendações', icon: Compass, end: false },
] as const;

export function AppShell() {
  const appName = import.meta.env.VITE_APP_NAME || 'Biblioteca Pessoal';
  const location = useLocation();
  const isAddRoute = location.pathname === '/adicionar';
  const { isOnline, isSyncing, pendingCount, lastError, syncNow } = useSync();

  const showSyncIndicator = !isOnline || pendingCount > 0 || Boolean(lastError);
  const pendingLabel =
    pendingCount === 1 ? '1 alteração pendente' : `${pendingCount} alterações pendentes`;

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--ink)]">
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-[var(--accent)] focus:text-[var(--surface)] focus:font-display focus:font-semibold focus:text-[13px] focus:shadow-[var(--shadow-accent)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--accent-dark)]"
      >
        Pular para o conteúdo principal
      </a>

      {/* Barra lateral — Desktop */}
      <aside
        aria-label="Barra lateral"
        className="hidden md:flex md:flex-col w-[244px] shrink-0 bg-[var(--surface)] border-r border-[var(--border)] px-4 pt-6 pb-6 sticky top-0 h-screen"
      >
        <Link
          to="/"
          className="flex items-center gap-2.5 px-2.5 pb-6 font-display font-bold text-[15px] tracking-[-0.02em] text-[var(--ink)]"
        >
          <span className="w-8 h-8 rounded-[10px] bg-[var(--soft)] text-[var(--accent)] grid place-items-center shrink-0">
            <BookOpen aria-hidden="true" className="w-[18px] h-[18px]" strokeWidth={2.2} />
          </span>
          <span className="truncate">{appName}</span>
        </Link>

        <nav aria-label="Navegação principal" className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] transition-colors',
                  isActive
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] font-semibold'
                    : 'text-[var(--muted)] font-medium hover:bg-[var(--bg)] hover:text-[var(--ink)]',
                ].join(' ')
              }
            >
              <Icon aria-hidden="true" className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-3 pt-6">
          <Link
            to="/adicionar"
            className="soft-btn-primary flex items-center justify-center gap-2 px-4 py-3 text-[14px] rounded-[14px] shadow-[var(--shadow-accent)]"
          >
            <Plus aria-hidden="true" className="w-[18px] h-[18px]" strokeWidth={2.4} />
            <span>Adicionar Livro</span>
          </Link>

          <NavLink
            to="/configuracoes"
            className={({ isActive }) =>
              [
                'flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-colors',
                isActive
                  ? 'bg-[var(--soft)] text-[var(--accent-dark)] font-semibold'
                  : 'text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
              ].join(' ')
            }
          >
            <Settings aria-hidden="true" className="w-4 h-4 shrink-0" strokeWidth={2} />
            <span>Configurações</span>
          </NavLink>
        </div>
      </aside>

      {/* Conteúdo principal */}
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="flex-1 min-w-0 px-4 pt-5 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:px-10 md:py-8 md:pb-16 max-w-[1120px] focus:outline-none"
      >
        {showSyncIndicator && (
          <div className="mb-4 flex items-center justify-between gap-3">
            <div
              role={lastError && isOnline && !isSyncing ? 'alert' : 'status'}
              aria-live={lastError && isOnline && !isSyncing ? 'assertive' : 'polite'}
              data-testid="sync-status-indicator"
              className={[
                'inline-flex flex-wrap items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium shadow-[var(--shadow-sm)]',
                lastError && isOnline && !isSyncing
                  ? 'border-[var(--border-danger)] bg-[var(--accent-tint)] text-[var(--danger)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-2)]',
              ].join(' ')}
            >
              {!isOnline ? (
                <>
                  <CloudOff
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-[var(--accent)] shrink-0"
                    strokeWidth={2.2}
                  />
                  <span>
                    Modo offline
                    {pendingCount > 0 ? ` · ${pendingLabel}` : ' · Biblioteca disponível'}
                  </span>
                </>
              ) : isSyncing ? (
                <>
                  <RefreshCw
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-[var(--accent)] animate-spin shrink-0"
                    strokeWidth={2.2}
                  />
                  <span>
                    Sincronizando{pendingCount > 0 ? ` (${pendingLabel})` : '...'}
                  </span>
                </>
              ) : lastError ? (
                <>
                  <RefreshCw
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-[var(--danger)] shrink-0"
                    strokeWidth={2.2}
                  />
                  <span>
                    Falha ao sincronizar: {lastError}
                    {pendingCount > 0 ? ` (${pendingLabel})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    className="ml-1 inline-flex items-center min-h-[44px] md:min-h-0 px-1.5 md:px-0 -my-1.5 md:my-0 font-semibold text-[var(--danger)] hover:underline cursor-pointer shrink-0"
                  >
                    Tentar novamente
                  </button>
                </>
              ) : (
                <>
                  <RefreshCw
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-[var(--accent)] shrink-0"
                    strokeWidth={2.2}
                  />
                  <span>{pendingLabel}</span>
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    className="ml-1 inline-flex items-center min-h-[44px] md:min-h-0 px-1.5 md:px-0 -my-1.5 md:my-0 font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer shrink-0"
                  >
                    Sincronizar
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        <Suspense
          fallback={
            <div className="py-12 grid place-items-center text-[var(--muted)] text-sm">
              Carregando...
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      {/* Dock flutuante em vidro fosco + botão circular '+' — Celular */}
      <div
        className="md:hidden fixed inset-x-3 sm:inset-x-4 z-30 flex items-center justify-center gap-2 sm:gap-2.5 pointer-events-none"
        style={{ bottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        <nav
          aria-label="Navegação inferior"
          className="soft-dock pointer-events-auto flex items-center gap-0.5 sm:gap-1 p-1 rounded-full max-w-full min-w-0"
        >
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-[60px] px-2 sm:px-3.5 py-1.5 rounded-full transition-colors shrink-0',
                  isActive
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]',
                ].join(' ')
              }
            >
              <Icon aria-hidden="true" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.1} />
              <span className="text-[12px] font-semibold leading-none whitespace-nowrap">
                {label}
              </span>
            </NavLink>
          ))}
        </nav>

        <Link
          to="/adicionar"
          aria-label="Adicionar Livro"
          aria-current={isAddRoute ? 'page' : undefined}
          className={[
            'pointer-events-auto w-12 h-12 shrink-0 rounded-full grid place-items-center text-[var(--surface)] transition-colors shadow-[var(--shadow-accent-strong)]',
            isAddRoute ? 'bg-[var(--accent-dark)]' : 'bg-[var(--accent)] hover:bg-[var(--accent-dark)]',
          ].join(' ')}
        >
          <Plus aria-hidden="true" className="w-5 h-5" strokeWidth={2.5} />
        </Link>
      </div>
    </div>
  );
}
