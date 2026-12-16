import { BookCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RecommendationCard } from '@shared/recommendations';
import { FavoriteTogglePill } from './ReadingSummaryCards';
import { StarRatingInput } from './StarRatingInput';

interface RecommendationAlreadyReadModalProps {
  card: RecommendationCard;
  busy: boolean;
  onClose: () => void;
  onConfirm: (values: { ratingHalfStars: number | null; isFavorite: boolean }) => Promise<void>;
}

export function RecommendationAlreadyReadModal({
  card,
  busy,
  onClose,
  onConfirm,
}: RecommendationAlreadyReadModalProps) {
  const [ratingHalfStars, setRatingHalfStars] = useState<number | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="already-read-modal-title"
        className="soft-card w-full sm:max-w-[440px] rounded-t-[26px] sm:rounded-[24px] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="already-read-modal-title"
              className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
            >
              Registrar como Lido
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5 leading-snug">
              {card.title} — {card.authors.join(', ')}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar painel"
            disabled={busy}
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[var(--bg)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold bg-[var(--acervo-bg)] text-[var(--acervo-fg)]">
            <BookCheck className="w-3.5 h-3.5" />
            Estado de leitura: Lido
          </span>
          <span className="inline-flex items-center rounded-full px-2.5 py-1 font-semibold bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)]">
            Situação de posse: Não possuo
          </span>
        </div>

        <div className="space-y-3 pt-1">
          <div>
            <p className="text-[12.5px] font-semibold text-[var(--ink-2)] mb-1.5">
              Avaliação (opcional)
            </p>
            <StarRatingInput
              value={ratingHalfStars}
              onChange={setRatingHalfStars}
              disabled={busy}
              ariaLabel={`Avaliação em estrelas para ${card.title}`}
            />
          </div>

          <div className="pt-1">
            <FavoriteTogglePill
              isFavorite={isFavorite}
              disabled={busy}
              onClick={() => setIsFavorite((prev) => !prev)}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-full px-4 py-2 text-[13px] font-semibold text-[var(--muted)] hover:bg-[var(--soft)] transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm({ ratingHalfStars, isFavorite })}
            className="rounded-full px-4 py-2 text-[13px] font-semibold bg-[var(--accent)] text-white hover:bg-[var(--accent-dark)] transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Salvando...' : 'Salvar como Lido'}
          </button>
        </div>
      </div>
    </div>
  );
}
