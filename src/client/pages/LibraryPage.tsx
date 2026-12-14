import { BookMarked, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

const SECTIONS = ['Todos', 'Acervo', 'Lista de desejos', 'Prateleiras', 'Séries'] as const;

export function LibraryPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
            Biblioteca
          </h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-1">
            Todos os seus Livros, Acervo, Lista de desejos, Prateleiras e Séries.
          </p>
        </div>
      </header>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {SECTIONS.map((label, index) => (
          <span
            key={label}
            className={[
              'px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap border',
              index === 0
                ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]',
            ].join(' ')}
          >
            {label}
          </span>
        ))}
      </div>

      <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
          <BookMarked className="w-5 h-5" strokeWidth={2} />
        </div>
        <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
          Sua Biblioteca ainda está vazia
        </h2>
        <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
          Quando você adicionar seus Livros, eles aparecerão aqui organizados por Situação de posse,
          Estado de leitura, Prateleiras e Séries.
        </p>
        <Link
          to="/adicionar"
          className="soft-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[14px] mt-5"
        >
          <Plus className="w-4 h-4" strokeWidth={2.4} />
          <span>Adicionar Livro</span>
        </Link>
      </section>
    </div>
  );
}
