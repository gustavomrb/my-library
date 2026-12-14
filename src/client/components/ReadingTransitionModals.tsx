import { CheckCircle2, Heart, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ABANDONMENT_REASONS,
  ABANDONMENT_REASON_LABELS,
  clamp,
  normalizeProgressFromPage,
  normalizeProgressFromPercent,
  type AbandonmentReason,
  type Book,
} from '@shared/books';
import { ProgressRing } from './ProgressRing';
import { StarRatingInput } from './StarRatingInput';

interface ModalShellProps {
  titleId: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}

function ModalShell({
  titleId,
  title,
  subtitle,
  onClose,
  busy = false,
  children,
}: ModalShellProps) {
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
        aria-labelledby={titleId}
        className="soft-card w-full sm:max-w-[460px] rounded-t-[26px] sm:rounded-[24px] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-[13px] text-[var(--muted)] mt-0.5 leading-snug">{subtitle}</p>
            )}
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

        {children}
      </div>
    </div>
  );
}

interface ProgressModalProps {
  book: Book;
  busy: boolean;
  onClose: () => void;
  onSaveProgress: (patch: { currentPage?: number; progressPercent?: number }) => Promise<void>;
  onMarkAsRead: () => Promise<void>;
}

export function ProgressModal({
  book,
  busy,
  onClose,
  onSaveProgress,
  onMarkAsRead,
}: ProgressModalProps) {
  const hasTotalPages = book.totalPages !== null && book.totalPages > 0;
  const totalPages = book.totalPages ?? 0;

  const [mode, setMode] = useState<'page' | 'percent'>(hasTotalPages ? 'page' : 'percent');
  const initialPage = hasTotalPages
    ? (book.currentPage ?? Math.round((book.progressPercent / 100) * totalPages))
    : 0;
  const [pageInput, setPageInput] = useState<string>(String(initialPage));
  const [percentInput, setPercentInput] = useState<string>(String(book.progressPercent));
  const [previewPage, setPreviewPage] = useState<number | null>(
    hasTotalPages ? initialPage : null,
  );
  const [previewPercent, setPreviewPercent] = useState<number>(book.progressPercent);

  function handlePageChange(raw: string) {
    setPageInput(raw);
    if (!hasTotalPages || raw.trim() === '') return;
    const numeric = Number(raw);
    if (Number.isNaN(numeric)) return;
    const normalized = normalizeProgressFromPage(numeric, totalPages);
    setPreviewPage(normalized.currentPage);
    setPreviewPercent(normalized.progressPercent);
    setPercentInput(String(normalized.progressPercent));
  }

  function handlePercentChange(raw: string) {
    setPercentInput(raw);
    if (raw.trim() === '') return;
    const numeric = Number(raw);
    if (Number.isNaN(numeric)) return;
    const clamped = clamp(Math.round(numeric), 0, 100);
    const normalized = normalizeProgressFromPercent(clamped, hasTotalPages ? totalPages : null);
    setPreviewPercent(normalized.progressPercent);
    setPreviewPage(normalized.currentPage);
    if (normalized.currentPage !== null) {
      setPageInput(String(normalized.currentPage));
    }
  }

  async function handleSubmit() {
    if (mode === 'page' && hasTotalPages) {
      const numeric = Number(pageInput);
      const safePage = Number.isNaN(numeric) ? (previewPage ?? 0) : clamp(Math.round(numeric), 0, totalPages);
      await onSaveProgress({ currentPage: safePage });
      return;
    }
    const numeric = Number(percentInput);
    const safePercent = Number.isNaN(numeric) ? previewPercent : clamp(Math.round(numeric), 0, 100);
    await onSaveProgress({ progressPercent: safePercent });
  }

  return (
    <ModalShell
      titleId="progress-modal-title"
      title="Atualizar Progresso de leitura"
      subtitle={book.title}
      onClose={onClose}
      busy={busy}
    >
      {hasTotalPages ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('page')}
            aria-pressed={mode === 'page'}
            className={[
              'px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer',
              mode === 'page'
                ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
            ].join(' ')}
          >
            Página (de {totalPages})
          </button>
          <button
            type="button"
            onClick={() => setMode('percent')}
            aria-pressed={mode === 'percent'}
            className={[
              'px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer',
              mode === 'percent'
                ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
            ].join(' ')}
          >
            Percentual (%)
          </button>
        </div>
      ) : (
        <p className="text-[12.5px] text-[var(--muted)] bg-[var(--bg)] rounded-xl px-3 py-2">
          Total de páginas não informado — acompanhando diretamente em percentual (0–100%).
        </p>
      )}

      <div className="flex items-center gap-4">
        <ProgressRing percent={previewPercent} size={62} strokeWidth={5} />

        <div className="flex-1 space-y-1.5">
          {mode === 'page' && hasTotalPages ? (
            <>
              <label
                htmlFor="progress-page-input"
                className="block text-[12.5px] font-semibold text-[var(--ink-2)]"
              >
                Página atual
              </label>
              <input
                id="progress-page-input"
                type="number"
                min={0}
                max={totalPages}
                inputMode="numeric"
                value={pageInput}
                onChange={(e) => handlePageChange(e.target.value)}
                className="soft-input"
              />
              <p className="text-[12px] text-[var(--muted)]">
                Equivalente a <strong className="text-[var(--ink)]">{previewPercent}%</strong> de{' '}
                {totalPages} páginas
              </p>
            </>
          ) : (
            <>
              <label
                htmlFor="progress-percent-input"
                className="block text-[12.5px] font-semibold text-[var(--ink-2)]"
              >
                Percentual concluído (%)
              </label>
              <input
                id="progress-percent-input"
                type="number"
                min={0}
                max={100}
                inputMode="numeric"
                value={percentInput}
                onChange={(e) => handlePercentChange(e.target.value)}
                className="soft-input"
              />
              {hasTotalPages && previewPage !== null && (
                <p className="text-[12px] text-[var(--muted)]">
                  Equivalente à <strong className="text-[var(--ink)]">página {previewPage}</strong>{' '}
                  de {totalPages}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="progress-range" className="sr-only">
          Ajustar percentual de progresso
        </label>
        <input
          id="progress-range"
          type="range"
          min={0}
          max={100}
          value={previewPercent}
          onChange={(e) => handlePercentChange(e.target.value)}
          className="w-full accent-[var(--accent)] cursor-pointer"
        />
      </div>

      {book.readingStatus === 'lendo' && previewPercent === 100 && (
        <div className="rounded-2xl bg-[var(--accent-tint)] border border-[var(--accent)]/20 p-3.5 flex items-center justify-between gap-3">
          <p className="text-[13px] font-medium text-[var(--accent-dark)]">
            Chegou a 100%! Deseja concluir a leitura?
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onMarkAsRead()}
            className="soft-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Marcar como Lido</span>
          </button>
        </div>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSubmit()}
          className="soft-btn-primary px-5 py-2.5 text-[13.5px] cursor-pointer"
        >
          {busy ? 'Salvando...' : 'Salvar progresso'}
        </button>
      </div>
    </ModalShell>
  );
}

interface ClosureModalProps {
  book: Book;
  busy: boolean;
  onSkip: () => void;
  onSave: (patch: {
    ratingHalfStars: number | null;
    isFavorite: boolean;
    impressionText: string | null;
    finishedAt: string | null;
  }) => Promise<void>;
}

export function ClosureModal({ book, busy, onSkip, onSave }: ClosureModalProps) {
  const [ratingHalfStars, setRatingHalfStars] = useState<number | null>(book.ratingHalfStars);
  const [isFavorite, setIsFavorite] = useState<boolean>(book.isFavorite);
  const [impressionText, setImpressionText] = useState<string>(book.impressionText ?? '');
  const [finishedAt, setFinishedAt] = useState<string>(book.finishedAt ?? '');

  return (
    <ModalShell
      titleId="closure-modal-title"
      title="Leitura concluída"
      subtitle={`${book.title} — quer registrar sua Avaliação agora?`}
      onClose={onSkip}
      busy={busy}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-[var(--ink-2)]">
              Pontuação em estrelas (opcional)
            </span>
            <button
              type="button"
              aria-pressed={isFavorite}
              onClick={() => setIsFavorite((prev) => !prev)}
              className={[
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer',
                isFavorite
                  ? 'bg-[var(--accent-tint)] text-[var(--accent-dark)] border-[var(--accent)]/35'
                  : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
              ].join(' ')}
            >
              <Heart
                className="w-3.5 h-3.5"
                fill={isFavorite ? 'var(--accent)' : 'none'}
                stroke={isFavorite ? 'var(--accent)' : 'currentColor'}
              />
              <span>{isFavorite ? 'Favorito' : 'Favoritar'}</span>
            </button>
          </div>
          <StarRatingInput
            value={ratingHalfStars}
            onChange={setRatingHalfStars}
            disabled={busy}
            ariaLabel="Pontuação em estrelas do fechamento"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="closure-impression"
            className="block text-[12.5px] font-semibold text-[var(--ink-2)]"
          >
            Impressão geral (opcional, privada)
          </label>
          <textarea
            id="closure-impression"
            rows={3}
            value={impressionText}
            onChange={(e) => setImpressionText(e.target.value)}
            placeholder="O que mais ficou desse Livro para você?"
            className="soft-input resize-y"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="closure-finished-at"
              className="block text-[12.5px] font-semibold text-[var(--ink-2)]"
            >
              Data de término
            </label>
            {finishedAt && (
              <button
                type="button"
                onClick={() => setFinishedAt('')}
                className="text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
              >
                Remover data
              </button>
            )}
          </div>
          <input
            id="closure-finished-at"
            type="date"
            value={finishedAt}
            onChange={(e) => setFinishedAt(e.target.value)}
            className="soft-input"
          />
        </div>
      </div>

      <div className="flex items-center gap-2.5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={onSkip}
          className="flex-1 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Agora não
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void onSave({
              ratingHalfStars,
              isFavorite,
              impressionText: impressionText.trim() ? impressionText.trim() : null,
              finishedAt: finishedAt.trim() ? finishedAt.trim() : null,
            })
          }
          className="flex-[1.3] soft-btn-primary px-4 py-2.5 text-[13.5px] cursor-pointer"
        >
          {busy ? 'Salvando...' : 'Salvar fechamento'}
        </button>
      </div>
    </ModalShell>
  );
}

interface AbandonmentModalProps {
  book: Book;
  busy: boolean;
  onSkip: () => void;
  onSave: (patch: {
    abandonmentReason: AbandonmentReason | null;
    abandonmentNote: string | null;
    ratingHalfStars: number | null;
  }) => Promise<void>;
}

export function AbandonmentModal({ book, busy, onSkip, onSave }: AbandonmentModalProps) {
  const [reason, setReason] = useState<AbandonmentReason | null>(book.abandonmentReason);
  const [note, setNote] = useState<string>(book.abandonmentNote ?? '');
  const [ratingHalfStars, setRatingHalfStars] = useState<number | null>(book.ratingHalfStars);

  const progressSummary =
    book.totalPages && book.currentPage !== null
      ? `progresso mantido em ${book.progressPercent}% (p. ${book.currentPage} de ${book.totalPages})`
      : `progresso mantido em ${book.progressPercent}%`;

  return (
    <ModalShell
      titleId="abandonment-modal-title"
      title="Pausa definitiva"
      subtitle={`${book.title} · ${progressSummary}`}
      onClose={onSkip}
      busy={busy}
    >
      <p className="text-[13px] text-[var(--muted)] leading-relaxed">
        Tudo bem largar uma leitura que não encaixou. Se quiser, registre o Motivo de abandono
        para calibrar suas futuras Recomendações.
      </p>

      <div className="space-y-4">
        <div className="space-y-2">
          <span className="block text-[12.5px] font-semibold text-[var(--ink-2)]">
            Motivo de abandono (opcional)
          </span>
          <div className="flex flex-wrap gap-2">
            {ABANDONMENT_REASONS.map((code) => {
              const selected = reason === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setReason((prev) => (prev === code ? null : code))}
                  className={[
                    'px-3 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer',
                    selected
                      ? 'bg-[var(--accent)] text-white border-transparent'
                      : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border-strong)] hover:bg-[var(--soft)]',
                  ].join(' ')}
                >
                  {ABANDONMENT_REASON_LABELS[code]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="abandonment-note-input"
            className="block text-[12.5px] font-semibold text-[var(--ink-2)]"
          >
            Nota curta (opcional)
          </label>
          <input
            id="abandonment-note-input"
            type="text"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex.: talvez tente novamente em outro momento"
            className="soft-input"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-[12.5px] font-semibold text-[var(--ink-2)]">
            Estrelas (opcional)
          </span>
          <StarRatingInput
            value={ratingHalfStars}
            onChange={setRatingHalfStars}
            disabled={busy}
            size="sm"
            ariaLabel="Pontuação em estrelas do abandono"
          />
        </div>
      </div>

      <div className="flex items-center gap-2.5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={onSkip}
          className="flex-1 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Agora não
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void onSave({
              abandonmentReason: reason,
              abandonmentNote: note.trim() ? note.trim() : null,
              ratingHalfStars,
            })
          }
          className="flex-[1.3] soft-btn-primary px-4 py-2.5 text-[13.5px] cursor-pointer"
        >
          {busy ? 'Salvando...' : 'Salvar motivo'}
        </button>
      </div>
    </ModalShell>
  );
}

interface ConfirmResetModalProps {
  bookTitle: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmResetModal({
  bookTitle,
  busy,
  onCancel,
  onConfirm,
}: ConfirmResetModalProps) {
  return (
    <ModalShell
      titleId="confirm-reset-modal-title"
      title="Voltar para Não iniciado?"
      subtitle={bookTitle}
      onClose={onCancel}
      busy={busy}
    >
      <p className="text-[14px] text-[var(--ink-2)] leading-relaxed">
        Este Livro já possui <strong>Avaliação</strong> ou marcação de <strong>Favorito</strong>.
        Voltar para <strong>Não iniciado</strong> vai limpar ambos e zerar o{' '}
        <strong>Progresso de leitura</strong> (suas Anotações serão preservadas).
      </p>

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onConfirm()}
          className="px-4 py-2.5 rounded-xl text-[13.5px] font-display font-semibold bg-[var(--danger)] text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
        >
          {busy ? 'Limpando...' : 'Limpar e voltar'}
        </button>
      </div>
    </ModalShell>
  );
}
