import { Check, PenLine, Quote, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import type { Book } from '@shared/books';
import {
  NOTE_TYPES,
  NOTE_TYPE_LABELS,
  getDefaultNoteProgressRefMode,
  getInitialNoteProgressRef,
  validateNoteDraft,
  type Note,
  type NoteType,
} from '@shared/notes';
import { Dialog } from './Dialog';
import { StatusBanner } from './StatusBanner';

export interface NoteFormPayload {
  type: NoteType;
  content: string;
  progressRefPage: number | null;
  progressRefPercent: number | null;
}

interface NoteFormModalProps {
  mode: 'create' | 'edit';
  book: Book;
  initialNote?: Note;
  busy: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (payload: NoteFormPayload) => Promise<void>;
}

function getInitialFormRef(mode: 'create' | 'edit', book: Book, initialNote?: Note) {
  if (mode === 'edit' && initialNote) {
    if (initialNote.progressRefPage !== null) {
      return {
        mode: 'page' as const,
        value: String(initialNote.progressRefPage),
        prefilled: false,
      };
    }
    if (initialNote.progressRefPercent !== null) {
      return {
        mode: 'percent' as const,
        value: String(initialNote.progressRefPercent),
        prefilled: false,
      };
    }
    return {
      mode: getDefaultNoteProgressRefMode(book.totalPages),
      value: '',
      prefilled: false,
    };
  }

  return getInitialNoteProgressRef(book);
}

export function NoteFormModal({
  mode,
  book,
  initialNote,
  busy,
  errorMessage,
  onClose,
  onSubmit,
}: NoteFormModalProps) {
  const initialRef = getInitialFormRef(mode, book, initialNote);

  const initialType: NoteType = mode === 'edit' && initialNote ? initialNote.type : 'pensamento';
  const initialContent = mode === 'edit' && initialNote ? initialNote.content : '';

  const [type, setType] = useState<NoteType>(initialType);
  const [content, setContent] = useState<string>(initialContent);
  const [refMode, setRefMode] = useState<'page' | 'percent'>(initialRef.mode);
  const [refValue, setRefValue] = useState<string>(initialRef.value);
  const [prefillTouched, setPrefillTouched] = useState<boolean>(!initialRef.prefilled);
  const [localError, setLocalError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<'content' | 'ref' | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const contentInputRef = useRef<HTMLTextAreaElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const errorId = 'note-form-error';

  const isDirty =
    mode === 'edit'
      ? content !== initialContent ||
        type !== initialType ||
        refMode !== initialRef.mode ||
        refValue !== initialRef.value
      : content.trim().length > 0 || (prefillTouched && refValue !== initialRef.value);

  function requestClose() {
    if (busy) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  const showingPrefillHint =
    mode === 'create' &&
    book.readingStatus === 'lendo' &&
    !prefillTouched &&
    refValue.trim().length > 0;

  function handleRefModeChange(nextMode: 'page' | 'percent') {
    if (nextMode === refMode) return;
    setRefMode(nextMode);
    if (localError) setLocalError(null);

    if (mode === 'create' && book.readingStatus === 'lendo' && !prefillTouched) {
      if (nextMode === 'page') {
        setRefValue(
          book.currentPage !== null && book.currentPage > 0 ? String(book.currentPage) : '',
        );
      } else {
        setRefValue(book.progressPercent > 0 ? String(book.progressPercent) : '');
      }
      return;
    }

    setRefValue('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    let progressRefPage: number | null = null;
    let progressRefPercent: number | null = null;

    const trimmedRef = refValue.trim();
    if (trimmedRef.length > 0) {
      const numeric = Number(trimmedRef);
      if (!Number.isFinite(numeric)) {
        setLocalError(
          refMode === 'page'
            ? 'A página de referência deve ser um número inteiro.'
            : 'O percentual de referência deve ser um número inteiro.',
        );
        setInvalidField('ref');
        refInputRef.current?.focus();
        return;
      }
      if (refMode === 'page') {
        progressRefPage = numeric;
      } else {
        progressRefPercent = numeric;
      }
    }

    const validated = validateNoteDraft({
      type,
      content,
      progressRefPage,
      progressRefPercent,
    });
    if (!validated.ok) {
      setLocalError(validated.message);
      const isRefError = !content.trim()
        ? false
        : /página|percentual|referência/i.test(validated.message);
      setInvalidField(isRefError ? 'ref' : 'content');
      if (isRefError) {
        refInputRef.current?.focus();
      } else {
        contentInputRef.current?.focus();
      }
      return;
    }

    setLocalError(null);
    setInvalidField(null);
    await onSubmit({
      type: validated.data.type,
      content: validated.data.content,
      progressRefPage: validated.data.progressRefPage,
      progressRefPercent: validated.data.progressRefPercent,
    });
  }

  const visibleError = localError ?? errorMessage;
  const title = mode === 'create' ? 'Nova Anotação' : 'Editar Anotação';
  const submitLabel =
    mode === 'create'
      ? busy
        ? 'Salvando...'
        : 'Salvar Anotação'
      : busy
        ? 'Salvando...'
        : 'Salvar alterações';

  return (
    <Dialog
      titleId="note-form-modal-title"
      busy={busy}
      sheetOnMobile
      onClose={requestClose}
      dialogClassName="soft-card w-full sm:max-w-[500px] max-h-[90vh] overflow-y-auto rounded-t-[26px] sm:rounded-[24px] px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="note-form-modal-title"
            className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)]"
          >
            {title}
          </h2>
          <p className="text-[13px] text-[var(--muted)] mt-0.5 truncate">{book.title}</p>
        </div>

        <button
          type="button"
          aria-label="Fechar"
          disabled={busy}
          onClick={requestClose}
          className="w-11 h-11 md:w-8 md:h-8 rounded-full bg-[var(--bg)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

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
              Continuar editando
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      {visibleError && <StatusBanner id={errorId} tone="error" message={visibleError} />}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Tipo da Anotação */}
        <div className="space-y-1.5">
          <span className="block text-[13px] font-semibold text-[var(--ink-2)]">
            Tipo da Anotação
          </span>
          <div
            role="group"
            aria-label="Tipo da Anotação"
            className="grid grid-cols-2 gap-2"
          >
            {NOTE_TYPES.map((noteType) => {
              const selected = type === noteType;
              const Icon = noteType === 'citacao' ? Quote : PenLine;
              return (
                <button
                  key={noteType}
                  type="button"
                  disabled={busy}
                  aria-pressed={selected}
                  onClick={() => setType(noteType)}
                  className={[
                    'inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold border transition-colors cursor-pointer',
                    selected
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                      : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border)] hover:bg-[var(--bg)]',
                  ].join(' ')}
                >
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={2} />
                  <span>{NOTE_TYPE_LABELS[noteType]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Texto livre */}
        <div className="space-y-1.5">
          <label
            htmlFor="note-content-input"
            className="block text-[13px] font-semibold text-[var(--ink-2)]"
          >
            Texto da Anotação
          </label>
          <textarea
            ref={contentInputRef}
            id="note-content-input"
            autoFocus
            rows={4}
            maxLength={10000}
            disabled={busy}
            required
            aria-invalid={invalidField === 'content' || undefined}
            aria-describedby={invalidField === 'content' && visibleError ? errorId : undefined}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              if (confirmDiscard) setConfirmDiscard(false);
              if (localError) setLocalError(null);
              if (invalidField === 'content') setInvalidField(null);
            }}
            placeholder={
              type === 'citacao'
                ? 'Registre um trecho ou frase marcante do Livro...'
                : 'Registre uma reflexão, teoria ou detalhe sobre a leitura...'
            }
            className={['soft-input resize-y min-h-[112px]', invalidField === 'content' ? '!border-[var(--danger)]' : '']
              .filter(Boolean)
              .join(' ')}
          />
        </div>

        {/* Referência opcional de página ou percentual */}
        <div className="space-y-2 rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--ink-2)]">
              Referência de progresso (opcional)
            </span>
            <div
              role="group"
              aria-label="Unidade da referência de progresso"
              className="inline-flex items-center gap-1.5 md:gap-1"
            >
              <button
                type="button"
                disabled={busy}
                aria-pressed={refMode === 'page'}
                onClick={() => handleRefModeChange('page')}
                className={[
                  'min-h-[44px] md:min-h-0 px-3.5 md:px-2.5 py-2 md:py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer',
                  refMode === 'page'
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                    : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
                ].join(' ')}
              >
                Página
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={refMode === 'percent'}
                onClick={() => handleRefModeChange('percent')}
                className={[
                  'min-h-[44px] md:min-h-0 px-3.5 md:px-2.5 py-2 md:py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer',
                  refMode === 'percent'
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-transparent'
                    : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
                ].join(' ')}
              >
                Percentual (%)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="note-progress-ref-input" className="sr-only">
              {refMode === 'page' ? 'Página de referência' : 'Percentual de referência (%)'}
            </label>
            <input
              ref={refInputRef}
              id="note-progress-ref-input"
              type="number"
              inputMode="numeric"
              min={0}
              max={refMode === 'page' ? 100000 : 100}
              disabled={busy}
              aria-invalid={invalidField === 'ref' || undefined}
              aria-describedby={invalidField === 'ref' && visibleError ? errorId : undefined}
              value={refValue}
              onChange={(e) => {
                setRefValue(e.target.value);
                setPrefillTouched(true);
                if (localError) setLocalError(null);
                if (invalidField === 'ref') setInvalidField(null);
              }}
              placeholder={
                refMode === 'page'
                  ? book.totalPages
                    ? `Ex.: página atual (de ${book.totalPages})`
                    : 'Ex.: 120'
                  : 'Ex.: 45'
              }
              className={['soft-input flex-1 !bg-[var(--surface)]', invalidField === 'ref' ? '!border-[var(--danger)]' : '']
                .filter(Boolean)
                .join(' ')}
            />
            {refValue.trim().length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRefValue('');
                  setPrefillTouched(true);
                  if (localError) setLocalError(null);
                }}
                className="min-h-[44px] md:min-h-0 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)] hover:text-[var(--danger)] hover:bg-[var(--accent-tint)] transition-colors cursor-pointer shrink-0"
              >
                Limpar
              </button>
            )}
          </div>

          {showingPrefillHint && (
            <p className="text-[12px] text-[var(--muted)]">
              Pré-preenchida com seu Progresso de leitura atual — você pode editar ou limpar.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={requestClose}
            className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
          >
            <Check aria-hidden="true" className="w-4 h-4" strokeWidth={2.5} />
            <span>{submitLabel}</span>
          </button>
        </div>
      </form>
    </Dialog>
  );
}

interface DeleteNoteModalProps {
  note: Note;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function DeleteNoteModal({ note, busy, onCancel, onConfirm }: DeleteNoteModalProps) {
  const preview =
    note.content.length > 140 ? `${note.content.slice(0, 140).trimEnd()}…` : note.content;

  return (
    <Dialog
      titleId="delete-note-dialog-title"
      busy={busy}
      onClose={onCancel}
      dialogClassName="soft-card w-full max-w-[430px] rounded-[24px] p-6 space-y-4"
    >
      <div className="space-y-1.5">
        <h2
          id="delete-note-dialog-title"
          className="font-display text-[19px] font-bold text-[var(--ink)]"
        >
          Excluir Anotação?
        </h2>
        <p className="text-[14px] text-[var(--muted)] leading-relaxed">
          Esta ação remove permanentemente esta Anotação ({NOTE_TYPE_LABELS[note.type]}).
        </p>
      </div>

      <p className="text-[14px] text-[var(--ink-2)] bg-[var(--bg)] border border-[var(--border)] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-line break-words">
        {preview}
      </p>

      <div className="flex items-center justify-end gap-2.5 pt-1">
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
          {busy ? 'Excluindo...' : 'Confirmar exclusão'}
        </button>
      </div>
    </Dialog>
  );
}
