import { useRef, useState, type FormEvent } from 'react';
import { BookOpen, Eye, EyeOff } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { StatusBanner } from '../components/StatusBanner';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [passwordInvalid, setPasswordInvalid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  if (loading) {
    return (
      <main className="min-h-screen grid place-items-center bg-[var(--bg)] text-[var(--muted)] text-sm">
        Carregando...
      </main>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    const missingEmail = !trimmedEmail;
    const missingPassword = !password;
    if (missingEmail || missingPassword) {
      setEmailInvalid(missingEmail);
      setPasswordInvalid(missingPassword);
      setError('Informe seu e-mail e sua senha.');
      if (missingEmail) {
        emailInputRef.current?.focus();
      } else {
        passwordInputRef.current?.focus();
      }
      return;
    }

    setEmailInvalid(false);
    setPasswordInvalid(false);
    setSubmitting(true);
    try {
      const result = await signIn(trimmedEmail, password);
      if (!result.ok) {
        setEmailInvalid(true);
        setPasswordInvalid(true);
        setError(result.message);
        return;
      }
      navigate('/', { replace: true });
    } finally {
      setSubmitting(false);
    }
  }

  const appName = import.meta.env.VITE_APP_NAME || 'Biblioteca Pessoal';
  const errorId = 'login-error';

  return (
    <main className="min-h-screen bg-[var(--bg)] flex items-center justify-center px-4 py-10">
      <div className="soft-card w-full max-w-[400px] rounded-[24px] p-7 sm:p-8">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-12 h-12 rounded-[16px] bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-4">
            <BookOpen aria-hidden="true" className="w-6 h-6" strokeWidth={2.1} />
          </div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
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
              ref={emailInputRef}
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              aria-invalid={emailInvalid || undefined}
              aria-describedby={emailInvalid && error ? errorId : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailInvalid) setEmailInvalid(false);
              }}
              placeholder="voce@exemplo.com"
              className={['soft-input', emailInvalid ? '!border-[var(--danger)]' : ''].join(' ')}
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Senha
            </label>
            <div className="relative">
              <input
                ref={passwordInputRef}
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                aria-invalid={passwordInvalid || undefined}
                aria-describedby={passwordInvalid && error ? errorId : undefined}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (passwordInvalid) setPasswordInvalid(false);
                }}
                placeholder="Sua senha"
                className={['soft-input !pr-12', passwordInvalid ? '!border-[var(--danger)]' : ''].join(' ')}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 md:w-9 md:h-9 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" className="w-4 h-4" />
                ) : (
                  <Eye aria-hidden="true" className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {error && <StatusBanner id={errorId} tone="error" message={error} />}

          <button
            type="submit"
            disabled={submitting}
            className="soft-btn-primary w-full py-3 px-4 text-[14px] mt-2 cursor-pointer"
          >
            {submitting ? 'Entrando...' : 'Entrar'}
          </button>

          <p className="text-[12px] text-[var(--muted)] text-center pt-1 leading-relaxed">
            Acesso exclusivo da leitora. Em caso de esquecimento, redefina a senha pelo CLI do
            servidor.
          </p>
        </form>
      </div>
    </main>
  );
}
