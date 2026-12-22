import { CheckCircle2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  ABANDONMENT_REASONS,
  ABANDONMENT_REASON_LABELS,
  clamp,
  normalizeProgressFromPage,
  normalizeProgressFromPercent,
  type AbandonmentReason,
  type Book,
} from '@shared/books';
import { BookCover } from './BookCover';
import { DatePickerInput } from './DatePickerInput';
import { Dialog } from './Dialog';
import { ProgressRing } from './ProgressRing';
import { FavoriteTogglePill } from './ReadingSummaryCards';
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
  return (
    <Dialog
      titleId={titleId}
      busy={busy}
      sheetOnMobile
      onClose={onClose}
      dialogClassName="soft-card w-full sm:max-w-[460px] rounded-t-[26px] sm:rounded-[24px] px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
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
          className="w-11 h-11 md:w-8 md:h-8 rounded-full bg-[var(--bg)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      {children}
    </Dialog>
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
  const [inputError, setInputError] = useState<string | null>(null);

  function handlePageChange(raw: string) {
    setPageInput(raw);
    if (inputError) setInputError(null);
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
    if (inputError) setInputError(null);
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
      const trimmed = pageInput.trim();
      if (trimmed === '') {
        setInputError('Informe a página atual antes de salvar.');
        return;
      }
      const numeric = Number(trimmed);
      if (!Number.isFinite(numeric)) {
        setInputError('Informe um número de página válido.');
        return;
      }
      setInputError(null);
      const safePage = clamp(Math.round(numeric), 0, totalPages);
      await onSaveProgress({ currentPage: safePage });
      return;
    }
    const trimmed = percentInput.trim();
    if (trimmed === '') {
      setInputError('Informe o percentual concluído antes de salvar.');
      return;
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) {
      setInputError('Informe um percentual válido (0 a 100).');
      return;
    }
    setInputError(null);
    const safePercent = clamp(Math.round(numeric), 0, 100);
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
              'min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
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
              'min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
              mode === 'percent'
                ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
            ].join(' ')}
          >
            Percentual (%)
          </button>
        </div>
      ) : (
        <p className="text-[12px] text-[var(--muted)] bg-[var(--bg)] rounded-xl px-3 py-2">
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
                className="block text-[13px] font-semibold text-[var(--ink-2)]"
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
                className="block text-[13px] font-semibold text-[var(--ink-2)]"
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
            className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-1.5 text-[13px] shrink-0 cursor-pointer"
          >
            <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Marcar como Lido</span>
          </button>
        </div>
      )}

      {inputError && (
        <p
          role="alert"
          className="rounded-xl px-3.5 py-2 text-[13px] font-medium bg-[var(--accent-tint)] text-[var(--danger)] border border-[var(--border-danger)]"
        >
          {inputError}
        </p>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSubmit()}
          className="soft-btn-primary min-h-[44px] md:min-h-0 px-5 py-2.5 text-[13px] cursor-pointer"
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
  onUndo?: () => void;
  onSave: (patch: {
    ratingHalfStars: number | null;
    isFavorite: boolean;
    impressionText: string | null;
    finishedAt: string | null;
  }) => Promise<void>;
}

export function ClosureModal({ book, busy, onSkip, onUndo, onSave }: ClosureModalProps) {
  const initialImpression = book.impressionText ?? '';
  const [ratingHalfStars, setRatingHalfStars] = useState<number | null>(book.ratingHalfStars);
  const [isFavorite, setIsFavorite] = useState<boolean>(book.isFavorite);
  const [impressionText, setImpressionText] = useState<string>(initialImpression);
  const [finishedAt, setFinishedAt] = useState<string | null>(book.finishedAt);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const hasTextDraft = impressionText.trim() !== initialImpression.trim();
  const isDirty =
    hasTextDraft ||
    ratingHalfStars !== book.ratingHalfStars ||
    isFavorite !== book.isFavorite ||
    finishedAt !== book.finishedAt;

  function requestClose() {
    if (busy) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onSkip();
  }

  const milestoneSubtitle =
    book.totalPages !== null && book.totalPages > 0
      ? `Mais um Livro concluído (${book.totalPages.toLocaleString('pt-BR')} páginas). Quer registrar sua Avaliação agora?`
      : 'Mais um Livro concluído — quer registrar sua Avaliação agora?';

  return (
    <ModalShell
      titleId="closure-modal-title"
      title="Leitura concluída"
      subtitle={milestoneSubtitle}
      onClose={requestClose}
      busy={busy}
    >
      <div className="flex items-center gap-3.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3">
        <div className="w-11 shrink-0">
          <BookCover
            title={book.title}
            authors={book.authors}
            coverUrl={book.coverUrl}
            coverSource={book.coverSource}
            compact
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[14px] font-bold text-[var(--ink)] truncate">
            {book.title}
          </p>
          <p className="text-[12px] text-[var(--muted)] truncate">
            {book.authors.join(', ')}
          </p>
        </div>
        {onUndo && (
          <button
            type="button"
            disabled={busy}
            onClick={onUndo}
            className="inline-flex items-center min-h-[44px] md:min-h-0 px-2.5 text-[12px] font-semibold text-[var(--accent-dark)] hover:underline shrink-0 cursor-pointer disabled:opacity-50"
          >
            Desfazer alteração
          </button>
        )}
      </div>
      {confirmDiscard && (
        <div
          role="alert"
          className="rounded-2xl bg-[var(--accent-tint)] border border-[var(--border-danger)] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <p className="text-[13px] font-medium text-[var(--ink-2)]">
            Descartar rascunho? Sua Avaliação de fechamento ainda não foi salva.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={onSkip}
              className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--ink-2)]">
              Pontuação em estrelas (opcional)
            </span>
            <FavoriteTogglePill
              isFavorite={isFavorite}
              disabled={busy}
              onClick={() => setIsFavorite((prev) => !prev)}
            />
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
            className="block text-[13px] font-semibold text-[var(--ink-2)]"
          >
            Impressão geral (opcional, privada)
          </label>
          <textarea
            id="closure-impression"
            rows={3}
            value={impressionText}
            onChange={(e) => {
              setImpressionText(e.target.value);
              if (confirmDiscard) setConfirmDiscard(false);
            }}
            placeholder="O que mais ficou desse Livro para você?"
            className="soft-input resize-y"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="closure-finished-at"
              className="block text-[13px] font-semibold text-[var(--ink-2)]"
            >
              Data de término
            </label>
            {finishedAt && (
              <button
                type="button"
                onClick={() => setFinishedAt(null)}
                className="inline-flex items-center min-h-[44px] md:min-h-0 text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
              >
                Remover data
              </button>
            )}
          </div>
          <DatePickerInput
            id="closure-finished-at"
            disabled={busy}
            value={finishedAt}
            onChange={setFinishedAt}
            calendarAriaLabel="Calendário de data de término"
            openCalendarAriaLabel="Abrir calendário de data de término"
          />
        </div>
      </div>

      <div className="flex items-center gap-2.5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={requestClose}
          className="flex-1 min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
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
              finishedAt,
            })
          }
          className="flex-[1.3] soft-btn-primary min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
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
  onUndo?: () => void;
  onSave: (patch: {
    abandonmentReason: AbandonmentReason | null;
    abandonmentNote: string | null;
    ratingHalfStars: number | null;
  }) => Promise<void>;
}

export function AbandonmentModal({ book, busy, onSkip, onUndo, onSave }: AbandonmentModalProps) {
  const initialNote = book.abandonmentNote ?? '';
  const [reason, setReason] = useState<AbandonmentReason | null>(book.abandonmentReason);
  const [note, setNote] = useState<string>(initialNote);
  const [ratingHalfStars, setRatingHalfStars] = useState<number | null>(book.ratingHalfStars);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty =
    reason !== book.abandonmentReason ||
    note.trim() !== initialNote.trim() ||
    ratingHalfStars !== book.ratingHalfStars;

  function requestClose() {
    if (busy) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onSkip();
  }

  const progressSummary =
    book.totalPages && book.currentPage !== null
      ? `progresso mantido em ${book.progressPercent}% (p. ${book.currentPage} de ${book.totalPages})`
      : `progresso mantido em ${book.progressPercent}%`;

  return (
    <ModalShell
      titleId="abandonment-modal-title"
      title="Pausa definitiva"
      subtitle={`${book.title} · ${progressSummary}`}
      onClose={requestClose}
      busy={busy}
    >
      {confirmDiscard && (
        <div
          role="alert"
          className="rounded-2xl bg-[var(--accent-tint)] border border-[var(--border-danger)] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <p className="text-[13px] font-medium text-[var(--ink-2)]">
            Descartar rascunho? Suas alterações ainda não foram salvas.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={onSkip}
              className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-[var(--muted)] leading-relaxed flex-1 min-w-[200px]">
          Tudo bem largar uma leitura que não encaixou. Se quiser, registre o Motivo de abandono
          para calibrar suas futuras Recomendações.
        </p>
        {onUndo && (
          <button
            type="button"
            disabled={busy}
            onClick={onUndo}
            className="inline-flex items-center min-h-[44px] md:min-h-0 px-2.5 text-[12px] font-semibold text-[var(--accent-dark)] hover:underline shrink-0 cursor-pointer disabled:opacity-50"
          >
            Desfazer alteração
          </button>
        )}
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <span className="block text-[13px] font-semibold text-[var(--ink-2)]">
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
                  onClick={() => {
                    setReason((prev) => (prev === code ? null : code));
                    if (confirmDiscard) setConfirmDiscard(false);
                  }}
                  className={[
                    'min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
                    selected
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border-strong)] hover:bg-[var(--soft)]/60',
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
            className="block text-[13px] font-semibold text-[var(--ink-2)]"
          >
            Nota curta (opcional)
          </label>
          <input
            id="abandonment-note-input"
            type="text"
            maxLength={500}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (confirmDiscard) setConfirmDiscard(false);
            }}
            placeholder="Ex.: talvez tente novamente em outro momento"
            className="soft-input"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-[13px] font-semibold text-[var(--ink-2)]">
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
          onClick={requestClose}
          className="flex-1 min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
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
          className="flex-[1.3] soft-btn-primary min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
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
          className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onConfirm()}
          className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-display font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
        >
          {busy ? 'Limpando...' : 'Limpar e voltar'}
        </button>
      </div>
    </ModalShell>
  );
}
