import { Check, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  OWNERSHIP_STATUS_LABELS,
  READING_STATUS_LABELS,
  type Book,
} from '@shared/books';
import { normalizeSearchText } from '@shared/shelves';
import { BookCover } from './BookCover';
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

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose]);

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError('Informe o nome da Prateleira.');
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
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shelf-name-modal-title"
        className="soft-card w-full max-w-[430px] rounded-[24px] p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="shelf-name-modal-title"
              className="font-display text-[19px] font-bold text-[var(--ink)]"
            >
              {title}
            </h2>
            <p className="text-[13.5px] text-[var(--muted)] mt-1">
              Escolha um nome único para organizar seus Livros.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            disabled={busy}
            onClick={onClose}
            className="w-8 h-8 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {visibleError && <StatusBanner tone="error" message={visibleError} />}

        <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="shelf-name-input"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Nome da Prateleira
            </label>
            <input
              id="shelf-name-input"
              type="text"
              autoFocus
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Ex.: Leituras de verão"
              className="soft-input"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="soft-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13.5px] cursor-pointer"
            >
              <Check className="w-4 h-4" strokeWidth={2.5} />
              <span>{submitLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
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
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-shelf-dialog-title"
        className="soft-card w-full max-w-[430px] rounded-[24px] p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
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
            {busy ? 'Excluindo...' : 'Confirmar exclusão'}
          </button>
        </div>
      </div>
    </div>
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

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose]);

  const filteredBooks = useMemo(() => {
    const normalizedQuery = normalizeSearchText(query);
    if (!normalizedQuery) return books;
    return books.filter((book) => {
      const haystack = normalizeSearchText(`${book.title} ${book.authors.join(' ')}`);
      return haystack.includes(normalizedQuery);
    });
  }, [books, query]);

  function toggleBook(bookId: string) {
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
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/35 backdrop-blur-[2px] sm:p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-shelf-books-title"
        className="soft-card w-full sm:max-w-[540px] max-h-[88vh] rounded-t-[26px] sm:rounded-[24px] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho do modal/sheet */}
        <div className="px-5 pt-5 pb-4 border-b border-[var(--border)] space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="manage-shelf-books-title"
                className="font-display text-[19px] font-bold text-[var(--ink)]"
              >
                Gerenciar livros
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
              onClick={onClose}
              className="w-8 h-8 rounded-xl text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {errorMessage && <StatusBanner tone="error" message={errorMessage} />}

          <div className="relative">
            <Search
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
                className="soft-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13.5px]"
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
                className="text-[13px] font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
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
                    'flex items-center gap-3 p-2.5 rounded-2xl border transition-colors cursor-pointer select-none',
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
                    <div className="font-display text-[13.5px] font-bold text-[var(--ink)] truncate">
                      {book.title}
                    </div>
                    <div className="text-[12px] text-[var(--muted)] truncate">
                      {book.authors.join(', ')}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-[var(--muted)]">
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
        <div className="px-5 py-4 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-end gap-2.5 shrink-0">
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
            onClick={() => void onSave(Array.from(selectedIds))}
            className="soft-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13.5px] cursor-pointer"
          >
            <Check className="w-4 h-4" strokeWidth={2.5} />
            <span>{busy ? 'Salvando...' : 'Salvar alterações'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
