import { useEffect, useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { changeAccountPassword } from '../lib/api';

export function SettingsPage() {
  const { user, updateName, signOut } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name ?? '');
  const [nameStatus, setNameStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.name !== undefined) {
      setName(user.name);
    }
  }, [user?.name]);

  async function handleSaveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNameStatus(null);

    const trimmed = name.trim();
    if (!trimmed) {
      setNameStatus({ type: 'error', text: 'Informe seu nome.' });
      return;
    }

    setSavingName(true);
    try {
      const result = await updateName(trimmed);
      if (!result.ok) {
        setNameStatus({ type: 'error', text: result.message });
        return;
      }
      setName(result.data.name);
      setNameStatus({ type: 'success', text: 'Nome atualizado com sucesso.' });
    } finally {
      setSavingName(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordStatus(null);

    if (!currentPassword) {
      setPasswordStatus({ type: 'error', text: 'Informe sua senha atual.' });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordStatus({
        type: 'error',
        text: 'A nova senha deve ter pelo menos 8 caracteres.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        type: 'error',
        text: 'A confirmação não coincide com a nova senha.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      const result = await changeAccountPassword(currentPassword, newPassword);
      if (!result.ok) {
        setPasswordStatus({ type: 'error', text: result.message });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus({ type: 'success', text: 'Senha alterada com sucesso.' });
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSignOut() {
    setSignOutError(null);
    setSigningOut(true);
    try {
      const result = await signOut();
      if (!result.ok) {
        setSignOutError(result.message);
        return;
      }
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="space-y-6 max-w-[640px]">
      <header>
        <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
          Configurações
        </h1>
        <p className="text-[13.5px] text-[var(--muted)] mt-1">
          Personalize sua saudação e gerencie o acesso da sua conta.
        </p>
      </header>

      {/* Bloco 1: Nome da leitora */}
      <section className="soft-card rounded-[20px] p-5 sm:p-6">
        <h2 className="font-display text-[16.5px] font-bold text-[var(--ink)]">
          Nome da leitora
        </h2>
        <p className="text-[13px] text-[var(--muted)] mt-1">
          Usado na saudação da tela Início.
        </p>

        <form onSubmit={handleSaveName} className="mt-4 space-y-3.5" noValidate>
          <div>
            <label
              htmlFor="settings-name"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Nome exibido
            </label>
            <input
              id="settings-name"
              name="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              className="soft-input"
            />
          </div>

          {nameStatus && (
            <div
              role={nameStatus.type === 'error' ? 'alert' : 'status'}
              className={[
                'rounded-xl px-3.5 py-2.5 text-[13px] font-medium border',
                nameStatus.type === 'success'
                  ? 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[rgba(43,110,84,0.16)]'
                  : 'bg-[var(--accent-tint)] text-[var(--danger)] border-[rgba(180,55,76,0.16)]',
              ].join(' ')}
            >
              {nameStatus.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingName}
            className="soft-btn-primary px-4 py-2.5 text-[14px] cursor-pointer"
          >
            {savingName ? 'Salvando...' : 'Salvar nome'}
          </button>
        </form>
      </section>

      {/* Bloco 2: Alterar senha */}
      <section className="soft-card rounded-[20px] p-5 sm:p-6">
        <h2 className="font-display text-[16.5px] font-bold text-[var(--ink)]">
          Alterar senha
        </h2>
        <p className="text-[13px] text-[var(--muted)] mt-1">
          Conta autenticada: <span className="font-medium text-[var(--ink-2)]">{user?.email}</span>
        </p>

        <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5" noValidate>
          <div>
            <label
              htmlFor="settings-current-password"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Senha atual
            </label>
            <input
              id="settings-current-password"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="soft-input"
            />
          </div>

          <div>
            <label
              htmlFor="settings-new-password"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Nova senha
            </label>
            <input
              id="settings-new-password"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="soft-input"
            />
          </div>

          <div>
            <label
              htmlFor="settings-confirm-password"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Confirmar nova senha
            </label>
            <input
              id="settings-confirm-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="soft-input"
            />
          </div>

          {passwordStatus && (
            <div
              role={passwordStatus.type === 'error' ? 'alert' : 'status'}
              className={[
                'rounded-xl px-3.5 py-2.5 text-[13px] font-medium border',
                passwordStatus.type === 'success'
                  ? 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[rgba(43,110,84,0.16)]'
                  : 'bg-[var(--accent-tint)] text-[var(--danger)] border-[rgba(180,55,76,0.16)]',
              ].join(' ')}
            >
              {passwordStatus.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingPassword}
            className="soft-btn-primary px-4 py-2.5 text-[14px] cursor-pointer"
          >
            {savingPassword ? 'Alterando...' : 'Alterar senha'}
          </button>
        </form>
      </section>

      {/* Bloco 3: Sair da conta */}
      <section className="soft-card rounded-[20px] p-5 sm:p-6">
        <h2 className="font-display text-[16.5px] font-bold text-[var(--ink)]">
          Sessão
        </h2>
        <p className="text-[13px] text-[var(--muted)] mt-1">
          Encerre sua sessão neste dispositivo sempre que precisar.
        </p>

        {signOutError && (
          <div
            role="alert"
            className="mt-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium bg-[var(--accent-tint)] text-[var(--danger)] border border-[rgba(180,55,76,0.16)]"
          >
            {signOutError}
          </div>
        )}

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[14px] font-semibold bg-[var(--accent-tint)] text-[var(--danger)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer disabled:opacity-60"
        >
          <LogOut className="w-4 h-4" strokeWidth={2} />
          <span>{signingOut ? 'Saindo...' : 'Sair da conta'}</span>
        </button>
      </section>
    </div>
  );
}
