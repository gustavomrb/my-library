import { Calendar, Heart, X } from 'lucide-react';
import type { RefObject } from 'react';
import {
  ABANDONMENT_REASON_LABELS,
  READING_STATUS_LABELS,
  canFavoriteReadingStatus,
  canRateReadingStatus,
  type Book,
} from '@shared/books';
import { DatePickerInput } from './DatePickerInput';
import { ProgressRing } from './ProgressRing';
import { StarRatingInput } from './StarRatingInput';

interface FavoriteTogglePillProps {
  isFavorite: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function FavoriteTogglePill({
  isFavorite,
  disabled = false,
  onClick,
}: FavoriteTogglePillProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={isFavorite}
      onClick={onClick}
      className={[
        'inline-flex items-center gap-1.5 min-h-[44px] md:min-h-[34px] px-3.5 md:px-3 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer disabled:opacity-50',
        isFavorite
          ? 'bg-[var(--accent-tint)] text-[var(--accent-dark)] border-[var(--accent)]/35'
          : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
      ].join(' ')}
    >
      <Heart
        aria-hidden="true"
        className="w-3.5 h-3.5"
        fill={isFavorite ? 'var(--accent)' : 'none'}
        stroke={isFavorite ? 'var(--accent)' : 'currentColor'}
      />
      <span>{isFavorite ? 'Favorito' : 'Favoritar'}</span>
    </button>
  );
}

interface ReadingDateFieldProps {
  id: string;
  label: string;
  clearAriaLabel: string;
  value: string | null;
  disabled: boolean;
  onChange: (next: string | null) => void;
}

function ReadingDateField({
  id,
  label,
  clearAriaLabel,
  value,
  disabled,
  onChange,
}: ReadingDateFieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-2)]"
        >
          <Calendar aria-hidden="true" className="w-3.5 h-3.5 text-[var(--muted)]" />
          <span>{label}</span>
        </label>
        {value && (
          <button
            type="button"
            disabled={disabled}
            aria-label={clearAriaLabel}
            onClick={() => onChange(null)}
            className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-2 -mr-2 md:px-0 md:mr-0 rounded-lg text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <X aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Limpar</span>
          </button>
        )}
      </div>
      <DatePickerInput
        id={id}
        disabled={disabled}
        value={value}
        onChange={onChange}
        calendarAriaLabel={`Calendário de ${label.toLocaleLowerCase('pt-BR')}`}
        openCalendarAriaLabel={`Abrir calendário de ${label.toLocaleLowerCase('pt-BR')}`}
      />
    </div>
  );
}

interface ReadingProgressCardProps {
  book: Book;
  busy: boolean;
  hideProgressButton?: boolean;
  onOpenProgress: () => void;
  onOpenAbandonment: () => void;
  onDateChange: (field: 'startedAt' | 'finishedAt', value: string | null) => void;
}

export function ReadingProgressCard({
  book,
  busy,
  hideProgressButton = false,
  onOpenProgress,
  onOpenAbandonment,
  onDateChange,
}: ReadingProgressCardProps) {
  const canUpdateProgress = book.readingStatus !== 'nao_iniciado';

  return (
    <section className="soft-card rounded-[22px] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <ProgressRing percent={book.progressPercent} size={58} strokeWidth={4.5} />
          <div>
            <h2 className="font-display text-[15px] font-bold text-[var(--ink)]">
              Progresso de leitura
            </h2>
            <p className="text-[14px] text-[var(--muted)] mt-0.5 tabular-nums">
              {book.totalPages !== null && book.totalPages > 0 ? (
                book.currentPage !== null ? (
                  <>
                    Página <strong className="text-[var(--ink)]">{book.currentPage}</strong> de{' '}
                    {book.totalPages} ({book.progressPercent}%)
                  </>
                ) : (
                  <>
                    {book.progressPercent}% de {book.totalPages} páginas
                  </>
                )
              ) : (
                <>{book.progressPercent}% concluído</>
              )}
            </p>
          </div>
        </div>

        {canUpdateProgress && !hideProgressButton && (
          <button
            type="button"
            disabled={busy}
            onClick={onOpenProgress}
            className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            Atualizar progresso
          </button>
        )}
      </div>

      {book.readingStatus === 'abandonado' && (
        <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-[12px] font-semibold text-[var(--muted)]">
              Motivo de abandono
            </div>
            <div className="text-[14px] font-semibold text-[var(--ink)]">
              {book.abandonmentReason
                ? ABANDONMENT_REASON_LABELS[book.abandonmentReason]
                : 'Nenhum motivo registrado'}
            </div>
            {book.abandonmentNote && (
              <p className="text-[13px] text-[var(--ink-2)] leading-relaxed">
                {book.abandonmentNote}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onOpenAbandonment}
            className="min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--soft)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
          >
            Editar motivo
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[var(--border)]">
        <ReadingDateField
          id="reading-started-at"
          label="Data de início"
          clearAriaLabel="Limpar data de início"
          value={book.startedAt}
          disabled={busy}
          onChange={(next) => onDateChange('startedAt', next)}
        />
        <ReadingDateField
          id="reading-finished-at"
          label="Data de término"
          clearAriaLabel="Limpar data de término"
          value={book.finishedAt}
          disabled={busy}
          onChange={(next) => onDateChange('finishedAt', next)}
        />
      </div>
    </section>
  );
}

interface BookEvaluationCardProps {
  book: Book;
  busy: boolean;
  savingImpression?: boolean;
  hideFavoriteToggle?: boolean;
  impressionDraft: string;
  sectionRef: RefObject<HTMLElement | null>;
  onImpressionDraftChange: (value: string) => void;
  onImpressionBlur?: () => void;
  onToggleFavorite: () => void;
  onRatingChange: (next: number | null) => void;
  onSaveImpression: () => void;
  onClearImpression: () => void;
}

export function BookEvaluationCard({
  book,
  busy,
  savingImpression = false,
  hideFavoriteToggle = false,
  impressionDraft,
  sectionRef,
  onImpressionDraftChange,
  onImpressionBlur,
  onToggleFavorite,
  onRatingChange,
  onSaveImpression,
  onClearImpression,
}: BookEvaluationCardProps) {
  const canRate = canRateReadingStatus(book.readingStatus);
  const canFavorite = canFavoriteReadingStatus(book.readingStatus);
  const isImpressionDirty =
    (impressionDraft.trim() || null) !== (book.impressionText ?? null);

  return (
    <section
      ref={sectionRef}
      aria-label="Sua Avaliação"
      className="soft-card rounded-[22px] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-[15px] font-bold text-[var(--ink)]">Sua Avaliação</h2>

        {!hideFavoriteToggle &&
          (canFavorite ? (
            <FavoriteTogglePill
              isFavorite={book.isFavorite}
              disabled={busy}
              onClick={onToggleFavorite}
            />
          ) : (
            <span className="text-[12px] text-[var(--muted)]">
              Favorito indisponível em {READING_STATUS_LABELS[book.readingStatus]}
            </span>
          ))}
        {hideFavoriteToggle && !canFavorite && (
          <span className="text-[12px] text-[var(--muted)]">
            Favorito indisponível em {READING_STATUS_LABELS[book.readingStatus]}
          </span>
        )}
      </div>

      {canRate ? (
        <div className="space-y-4">
          <StarRatingInput
            value={book.ratingHalfStars}
            onChange={onRatingChange}
            disabled={busy}
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="book-impression-text"
                className="block text-[13px] font-semibold text-[var(--ink-2)]"
              >
                Impressão geral (100% privada)
              </label>
              <span
                aria-live="polite"
                className={[
                  'text-[12px] font-medium',
                  savingImpression
                    ? 'text-[var(--muted)]'
                    : isImpressionDirty
                      ? 'text-[var(--accent-dark)]'
                      : 'text-[var(--acervo-fg)]',
                ].join(' ')}
              >
                {savingImpression
                  ? 'Salvando...'
                  : isImpressionDirty
                    ? 'Alterações não salvas'
                    : book.impressionText
                      ? 'Salvo automaticamente'
                      : ''}
              </span>
            </div>
            <textarea
              id="book-impression-text"
              rows={3}
              disabled={busy}
              value={impressionDraft}
              onChange={(e) => onImpressionDraftChange(e.target.value)}
              onBlur={() => {
                if (isImpressionDirty && !savingImpression) {
                  onImpressionBlur?.();
                }
              }}
              placeholder="O que ficou desse Livro para você?"
              className="soft-input resize-y"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              {book.impressionText && (
                <button
                  type="button"
                  disabled={busy || savingImpression}
                  onClick={onClearImpression}
                  className="min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] transition-colors cursor-pointer"
                >
                  Limpar impressão
                </button>
              )}
              <button
                type="button"
                disabled={busy || savingImpression || !isImpressionDirty}
                onClick={onSaveImpression}
                className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {savingImpression ? 'Salvando...' : 'Salvar impressão'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-[14px] text-[var(--muted)] leading-relaxed">
          A Avaliação e o Favorito ficam disponíveis assim que você iniciar a leitura deste Livro.
        </p>
      )}
    </section>
  );
}
