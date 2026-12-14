import { Compass } from 'lucide-react';

export function RecommendationsPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
          Recomendações
        </h1>
        <p className="text-[13.5px] text-[var(--muted)] mt-1">
          Descobertas alinhadas ao seu gosto real, mantendo suas Anotações sempre privadas.
        </p>
      </header>

      <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center flex flex-col items-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--soft)] text-[var(--accent)] grid place-items-center mb-3.5">
          <Compass className="w-5 h-5" strokeWidth={2} />
        </div>
        <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
          Recomendações em preparação
        </h2>
        <p className="text-[14px] text-[var(--muted)] mt-1 max-w-[46ch]">
          Assim que você registrar e avaliar seus Livros na Biblioteca, suas Recomendações pessoais
          aparecerão aqui.
        </p>
      </section>
    </div>
  );
}
