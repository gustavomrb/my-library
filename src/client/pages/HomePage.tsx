import { BookMarked, Compass, Plus, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function HomePage() {
  const { user } = useAuth();
  const displayName = user?.name || 'Leitora';

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] leading-tight text-[var(--ink)]">
            Olá, {displayName}
          </h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-1">
            Seu espaço pessoal de leitura e descoberta.
          </p>
        </div>

        <Link
          to="/configuracoes"
          aria-label="Configurações"
          className="md:hidden w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] grid place-items-center shrink-0 hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <Settings className="w-[18px] h-[18px]" strokeWidth={2} />
        </Link>
      </header>

      <section className="soft-card rounded-[22px] p-6 sm:p-7">
        <h2 className="font-display text-[18px] font-bold tracking-[-0.02em] text-[var(--ink)]">
          Comece sua Biblioteca
        </h2>
        <p className="text-[14px] text-[var(--muted)] mt-1.5 max-w-[52ch] leading-relaxed">
          Registre os Livros do seu Acervo e da sua Lista de desejos para acompanhar seu Progresso
          de leitura e guardar suas Anotações em um só lugar.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            to="/adicionar"
            className="soft-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[14px]"
          >
            <Plus className="w-4 h-4" strokeWidth={2.4} />
            <span>Adicionar primeiro Livro</span>
          </Link>

          <Link
            to="/biblioteca"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors"
          >
            <BookMarked className="w-4 h-4" strokeWidth={2} />
            <span>Abrir Biblioteca</span>
          </Link>

          <Link
            to="/recomendacoes"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors"
          >
            <Compass className="w-4 h-4" strokeWidth={2} />
            <span>Ver Recomendações</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
