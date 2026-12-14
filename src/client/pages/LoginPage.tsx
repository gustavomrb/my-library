import { useState, type FormEvent } from 'react';
import { BookOpen } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-[var(--bg)] text-[var(--muted)] text-sm">
        Carregando...
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Informe seu e-mail e sua senha.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn(trimmedEmail, password);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      navigate('/', { replace: true });
    } finally {
      setSubmitting(false);
    }
  }

  const appName = import.meta.env.VITE_APP_NAME || 'Biblioteca Pessoal';

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center px-4 py-10">
      <div className="soft-card w-full max-w-[400px] rounded-[24px] p-7 sm:p-8">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-12 h-12 rounded-[16px] bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-4">
            <BookOpen className="w-6 h-6" strokeWidth={2.1} />
          </div>
          <h1 className="font-display text-[24px] font-bold tracking-[-0.03em] text-[var(--ink)]">
            {appName}
          </h1>
          <p className="text-[14px] text-[var(--muted)] mt-1.5">
            Acesso privado à sua Biblioteca
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-email"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              E-mail
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
              className="soft-input"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Senha
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Sua senha"
              className="soft-input"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl px-3.5 py-2.5 text-[13px] font-medium bg-[var(--accent-tint)] text-[var(--danger)] border border-[rgba(180,55,76,0.16)]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="soft-btn-primary w-full py-3 px-4 text-[14.5px] mt-2 cursor-pointer"
          >
            {submitting ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </div>
    </div>
  );
}
