import { AlertTriangle, ExternalLink, PenLine, ScanBarcode } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  type Book,
} from '@shared/books';

export interface ScanFallbackState {
  isbn: string;
  reason: 'not_found' | 'network_error';
  message: string;
  existingBook: Book | null;
}

export function ScannedDuplicateAlert({ book }: { book: Book }) {
  return (
    <div
      role="alert"
      className="rounded-2xl p-4 bg-[var(--accent-tint)]/75 border border-[var(--accent)]/35"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle aria-hidden="true" className="w-4 h-4 text-[var(--accent-dark)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[14px] font-semibold text-[var(--ink)]">
              Este Livro já está na sua Biblioteca
            </p>
            <p className="text-[12px] text-[var(--ink-2)]">
              Encontramos &ldquo;{book.title}&rdquo; registrado em{' '}
              <strong>{OWNERSHIP_STATUS_LABELS[book.ownershipStatus]}</strong> (
              {READING_STATUS_LABELS[book.readingStatus]}). Revise antes de salvar para evitar
              duplicatas.
            </p>
          </div>
        </div>

        <Link
          to={`/livros/${book.id}`}
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors shrink-0"
        >
          <ExternalLink aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Abrir na Biblioteca</span>
        </Link>
      </div>
    </div>
  );
}

export function ScanFallbackCard({
  fallback,
  onRegisterManually,
  onScanAnother,
}: {
  fallback: ScanFallbackState;
  onRegisterManually: () => void;
  onScanAnother: () => void;
}) {
  return (
    <section
      aria-label="Resultado do leitor de código de barras"
      className="soft-card rounded-[22px] p-5 sm:p-6 space-y-4 border border-[var(--accent)]/25"
    >
      <div className="space-y-1.5">
        <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
          {fallback.reason === 'network_error'
            ? 'Não foi possível consultar o ISBN agora'
            : 'ISBN não encontrado nas bases externas'}
        </h2>
        <p className="text-[14px] text-[var(--muted)]">{fallback.message}</p>
      </div>

      {fallback.existingBook && <ScannedDuplicateAlert book={fallback.existingBook} />}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onRegisterManually}
          className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
        >
          <PenLine aria-hidden="true" className="w-4 h-4" />
          <span>Cadastrar manualmente</span>
        </button>
        <button
          type="button"
          onClick={onScanAnother}
          className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ScanBarcode aria-hidden="true" className="w-4 h-4" />
          <span>Escanear outro código</span>
        </button>
      </div>
    </section>
  );
}
