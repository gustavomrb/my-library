import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

export function AddBookPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
          Adicionar Livro
        </h1>
        <p className="text-[13.5px] text-[var(--muted)] mt-1">
          Cadastre um Livro na sua Biblioteca por busca, código de barras ou manualmente.
        </p>
      </header>

      <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
          <Plus className="w-5 h-5" strokeWidth={2.3} />
        </div>
        <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
          Catalogação em breve
        </h2>
        <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[44ch]">
          O cadastro de Livros será habilitado na próxima entrega da Biblioteca.
        </p>
        <Link
          to="/biblioteca"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors mt-5"
        >
          Voltar para Biblioteca
        </Link>
      </section>
    </div>
  );
}
