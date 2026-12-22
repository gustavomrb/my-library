import { Check, Search, X } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  type Book,
} from '@shared/books';
import { matchesBookSearch } from '../lib/shelf-ui';
import { BookCover } from './BookCover';
import { Dialog } from './Dialog';
import { StatusBanner } from './StatusBanner';

interface ShelfNameModalProps {
  mode: 'create' | 'rename';
  initialName?: string;
  busy: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}

export function ShelfNameModal({
  mode,
  initialName = '',
  busy,
  errorMessage,
  onClose,
  onSubmit,
}: ShelfNameModalProps) {
  const [name, setName] = useState(initialName);
  const [localError, setLocalError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const errorId = 'shelf-name-error';

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError('Informe o nome da Prateleira.');
      nameInputRef.current?.focus();
      return;
    }
    setLocalError(null);
    await onSubmit(trimmed);
  }

  const title = mode === 'create' ? 'Nova Prateleira' : 'Renomear Prateleira';
  const submitLabel =
    mode === 'create'
      ? busy
        ? 'Criando...'
        : 'Criar Prateleira'
      : busy
        ? 'Salvando...'
        : 'Salvar nome';

  const visibleError = localError ?? errorMessage;

  return (
    <Dialog
      titleId="shelf-name-modal-title"
      busy={busy}
      onClose={onClose}
      dialogClassName="soft-card w-full max-w-[430px] rounded-[24px] p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            id="shelf-name-modal-title"
            className="font-display text-[19px] font-bold text-[var(--ink)]"
          >
            {title}
          </h2>
          <p className="text-[14px] text-[var(--muted)] mt-1">
            Escolha um nome único para organizar seus Livros.
          </p>
        </div>
        <button
          type="button"
          aria-label="Fechar"
          disabled={busy}
          onClick={onClose}
          className="w-11 h-11 md:w-8 md:h-8 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      {visibleError && <StatusBanner id={errorId} tone="error" message={visibleError} />}

      <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="shelf-name-input"
            className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
          >
            Nome da Prateleira
          </label>
          <input
            ref={nameInputRef}
            id="shelf-name-input"
            type="text"
            autoFocus
            required
            maxLength={80}
            aria-invalid={Boolean(visibleError) || undefined}
            aria-describedby={visibleError ? errorId : undefined}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder="Ex.: Leituras de verão"
            className={['soft-input', visibleError ? '!border-[var(--danger)]' : '']
              .filter(Boolean)
              .join(' ')}
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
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

interface DeleteShelfModalProps {
  shelfName: string;
  bookCount: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function DeleteShelfModal({
  shelfName,
  bookCount,
  busy,
  onCancel,
  onConfirm,
}: DeleteShelfModalProps) {
  return (
    <Dialog
      titleId="delete-shelf-dialog-title"
      busy={busy}
      onClose={onCancel}
      dialogClassName="soft-card w-full max-w-[430px] rounded-[24px] p-6 space-y-4"
    >
      <div className="space-y-1.5">
        <h2
          id="delete-shelf-dialog-title"
          className="font-display text-[19px] font-bold text-[var(--ink)]"
        >
          Excluir Prateleira?
        </h2>
        <p className="text-[14px] text-[var(--muted)] leading-relaxed">
          Tem certeza que deseja excluir{' '}
          <strong className="text-[var(--ink)]">{shelfName}</strong>? Os Livros{' '}
          {bookCount > 0 ? `(${bookCount}) ` : ''}permanecem intactos na sua Biblioteca — apenas
          esta Prateleira e seus vínculos serão removidos.
        </p>
      </div>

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
          {busy ? 'Excluindo...' : 'Confirmar exclusão'}
        </button>
      </div>
    </Dialog>
  );
}

interface ManageShelfBooksModalProps {
  shelfName: string;
  books: Book[];
  initialBookIds: string[];
  busy: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSave: (selectedBookIds: string[]) => Promise<void>;
}

export function ManageShelfBooksModal({
  shelfName,
  books,
  initialBookIds,
  busy,
  errorMessage,
  onClose,
  onSave,
}: ManageShelfBooksModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(initialBookIds));
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const initialIdSet = useMemo(() => new Set(initialBookIds), [initialBookIds]);
  const isDirty = useMemo(() => {
    if (selectedIds.size !== initialIdSet.size) return true;
    for (const id of selectedIds) {
      if (!initialIdSet.has(id)) return true;
    }
    return false;
  }, [selectedIds, initialIdSet]);

  function requestClose() {
    if (busy) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  const filteredBooks = useMemo(
    () => books.filter((book) => matchesBookSearch(book, query)),
    [books, query],
  );

  function toggleBook(bookId: string) {
    if (confirmDiscard) setConfirmDiscard(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) {
        next.delete(bookId);
      } else {
        next.add(bookId);
      }
      return next;
    });
  }

  return (
    <Dialog
      titleId="manage-shelf-books-title"
      busy={busy}
      sheetOnMobile
      onClose={requestClose}
      dialogClassName="soft-card w-full sm:max-w-[540px] max-h-[88vh] rounded-t-[26px] sm:rounded-[24px] flex flex-col overflow-hidden"
    >
      {/* Cabeçalho do modal/sheet */}
      <div className="px-5 pt-5 pb-4 border-b border-[var(--border)] space-y-3 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="manage-shelf-books-title"
              className="font-display text-[19px] font-bold text-[var(--ink)]"
            >
              Gerenciar Livros
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-0.5 truncate">
              {shelfName} ·{' '}
              {selectedIds.size === 1
                ? '1 Livro selecionado'
                : `${selectedIds.size} Livros selecionados`}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            disabled={busy}
            onClick={requestClose}
            className="w-11 h-11 md:w-8 md:h-8 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer shrink-0"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {confirmDiscard && (
          <div
            role="alert"
            className="rounded-2xl bg-[var(--accent-tint)] border border-[var(--border-danger)] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <p className="text-[13px] font-medium text-[var(--ink-2)]">
              Descartar alterações na seleção de Livros?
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
                onClick={onClose}
                className="min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--danger)] text-[var(--surface)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        {errorMessage && <StatusBanner tone="error" message={errorMessage} />}

        <div className="relative">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={2}
          />
          <input
            type="search"
            aria-label="Buscar Livros na Biblioteca"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por título ou Autor..."
            className="soft-input !pl-10 !py-2.5 text-[14px]"
          />
        </div>
      </div>

      {/* Lista rolável de Livros com caixas de seleção */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5">
        {books.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-3">
            <p className="text-[14px] text-[var(--muted)]">
              Sua Biblioteca ainda não tem Livros cadastrados.
            </p>
            <Link
              to="/adicionar"
              className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 text-[13px]"
            >
              Adicionar primeiro Livro
            </Link>
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2">
            <p className="text-[14px] text-[var(--muted)]">
              Nenhum Livro encontrado para &ldquo;{query.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="inline-flex items-center justify-center min-h-[44px] md:min-h-0 px-3 py-2 md:p-0 text-[13px] font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
            >
              Limpar busca
            </button>
          </div>
        ) : (
          filteredBooks.map((book) => {
            const checked = selectedIds.has(book.id);
            return (
              <label
                key={book.id}
                className={[
                  '[content-visibility:auto] [contain-intrinsic-size:auto_76px] flex items-center gap-3 p-2.5 rounded-2xl border transition-colors cursor-pointer select-none',
                  checked
                    ? 'bg-[var(--accent-tint)]/75 border-[var(--accent)]/30'
                    : 'bg-[var(--surface)] border-transparent hover:bg-[var(--bg)]',
                ].join(' ')}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy}
                  onChange={() => toggleBook(book.id)}
                  className="w-4.5 h-4.5 rounded accent-[var(--accent)] shrink-0 cursor-pointer"
                />
                <div className="w-9 shrink-0">
                  <BookCover
                    title={book.title}
                    authors={book.authors}
                    coverUrl={book.coverUrl}
                    coverSource={book.coverSource}
                    compact
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[14px] font-bold text-[var(--ink)] truncate">
                    {book.title}
                  </div>
                  <div className="text-[12px] text-[var(--muted)] truncate">
                    {book.authors.join(', ')}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[12px] text-[var(--muted)]">
                    <span>{OWNERSHIP_STATUS_LABELS[book.ownershipStatus]}</span>
                    <span>·</span>
                    <span>{READING_STATUS_LABELS[book.readingStatus]}</span>
                  </div>
                </div>
              </label>
            );
          })
        )}
      </div>

      {/* Rodapé com confirmação em lote */}
      <div className="px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-end gap-2.5 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={requestClose}
          className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onSave(Array.from(selectedIds))}
          className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
        >
          <Check aria-hidden="true" className="w-4 h-4" strokeWidth={2.5} />
          <span>{busy ? 'Salvando...' : 'Salvar alterações'}</span>
        </button>
      </div>
    </Dialog>
  );
}
