import { BookCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { RecommendationCard } from '@shared/recommendations';
import { Dialog } from './Dialog';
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

  return (
    <Dialog
      titleId="already-read-modal-title"
      busy={busy}
      sheetOnMobile
      onClose={onClose}
      dialogClassName="soft-card w-full sm:max-w-[440px] rounded-t-[26px] sm:rounded-[24px] px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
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
            className="w-11 h-11 md:w-8 md:h-8 rounded-full bg-[var(--bg)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold bg-[var(--acervo-bg)] text-[var(--acervo-fg)]">
            <BookCheck aria-hidden="true" className="w-3.5 h-3.5" />
            Estado de leitura: Lido
          </span>
          <span className="inline-flex items-center rounded-full px-2.5 py-1 font-semibold bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)]">
            Situação de posse: Não possuo
          </span>
        </div>

        <div className="space-y-3 pt-1">
          <div>
            <p className="text-[12px] font-semibold text-[var(--ink-2)] mb-1.5">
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

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm({ ratingHalfStars, isFavorite })}
            className="soft-btn-primary min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
          >
            {busy ? 'Salvando...' : 'Salvar como Lido'}
          </button>
        </div>
    </Dialog>
  );
}
