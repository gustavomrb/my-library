import {
  ArrowLeft,
  BookOpen,
  Check,
  Headphones,
  MoreHorizontal,
  Tablet,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  BOOK_FORMAT_LABELS,
  OWNERSHIP_STATUSES,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUSES,
  READING_STATUS_LABELS,
  type Book,
  type BookFormat,
  type OwnershipStatus,
  type ReadingStatus,
} from '@shared/books';
import { BookCover } from '../components/BookCover';
import {
  BookMetadataFields,
  bookToFormState,
  parseBookFormState,
  type BookFormState,
} from '../components/BookMetadataFields';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { deleteBook, fetchBook, updateBook } from '../lib/books-api';

type DetailTab = 'resumo' | 'anotacoes' | 'detalhes';

const OWNERSHIP_PILL_STYLE: Record<OwnershipStatus, string> = {
  no_acervo: 'bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border-[var(--acervo-fg)]/20',
  lista_de_desejos: 'bg-[var(--desejos-bg)] text-[var(--desejos-fg)] border-[var(--desejos-fg)]/20',
  nao_possuo: 'bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)] border-[var(--naopossuo-fg)]/20',
};

const FORMAT_ICONS: Record<BookFormat, typeof BookOpen> = {
  fisico: BookOpen,
  ebook: Tablet,
  audiobook: Headphones,
};

interface BookDetailLocationState {
  statusMessage?: string;
}

export function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as BookDetailLocationState | null;

  const [book, setBook] = useState<Book | null>(null);
  const [form, setForm] = useState<BookFormState | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('resumo');
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(
    locationState?.statusMessage
      ? { tone: 'success', message: locationState.statusMessage }
      : null,
  );

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) {
        setNotFoundError('Livro não encontrado.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setNotFoundError(null);
      const result = await fetchBook(id);
      if (!active) return;
      if (result.ok) {
        setBook(result.data);
        setForm(bookToFormState(result.data));
      } else {
        setNotFoundError(result.message);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [menuOpen]);

  async function handleOwnershipChange(nextOwnership: OwnershipStatus) {
    if (!book || book.ownershipStatus === nextOwnership) return;
    setUpdatingStatus(true);
    setFeedback(null);
    const result = await updateBook(book.id, { ownershipStatus: nextOwnership });
    setUpdatingStatus(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    setBook(result.data);
    setForm((prev) =>
      prev ? { ...prev, ownershipStatus: result.data.ownershipStatus } : bookToFormState(result.data),
    );
    setFeedback({
      tone: 'success',
      message: `Situação de posse atualizada para ${OWNERSHIP_STATUS_LABELS[result.data.ownershipStatus]}.`,
    });
  }

  async function handleReadingStatusChange(nextReading: ReadingStatus) {
    if (!book || book.readingStatus === nextReading) return;
    setUpdatingStatus(true);
    setFeedback(null);
    const result = await updateBook(book.id, { readingStatus: nextReading });
    setUpdatingStatus(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    setBook(result.data);
    setForm((prev) =>
      prev ? { ...prev, readingStatus: result.data.readingStatus } : bookToFormState(result.data),
    );
    setFeedback({
      tone: 'success',
      message: `Estado de leitura atualizado para ${READING_STATUS_LABELS[result.data.readingStatus]}.`,
    });
  }

  async function handleSaveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!book || !form) return;
    setFeedback(null);

    const parsed = parseBookFormState(form);
    if (!parsed.ok) {
      setFeedback({ tone: 'error', message: parsed.message });
      return;
    }

    setSaving(true);
    const result = await updateBook(book.id, parsed.data);
    setSaving(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    setBook(result.data);
    setForm(bookToFormState(result.data));
    setFeedback({ tone: 'success', message: 'Detalhes do Livro atualizados com sucesso.' });
  }

  async function handleConfirmDelete() {
    if (!book) return;
    setDeleting(true);
    const result = await deleteBook(book.id);
    setDeleting(false);

    if (!result.ok) {
      setConfirmDeleteOpen(false);
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    navigate('/biblioteca', {
      replace: true,
      state: { statusMessage: `Livro "${book.title}" excluído da Biblioteca.` },
    });
  }

  if (loading) {
    return (
      <div className="space-y-4 max-w-[820px] animate-pulse">
        <div className="h-5 w-36 rounded bg-[var(--soft)]" />
        <div className="soft-card rounded-[22px] p-5 flex gap-4">
          <div className="w-[88px] sm:w-[108px] aspect-[2/3] rounded-[var(--radius-cover)] bg-[var(--soft)] shrink-0" />
          <div className="flex-1 space-y-2.5">
            <div className="h-6 w-2/3 rounded bg-[var(--soft)]" />
            <div className="h-4 w-1/3 rounded bg-[var(--soft)]/70" />
          </div>
        </div>
      </div>
    );
  }

  if (notFoundError || !book || !form) {
    return (
      <div className="space-y-5 max-w-[680px]">
        <Link
          to="/biblioteca"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Biblioteca</span>
        </Link>

        <section className="soft-card rounded-[22px] p-6 sm:p-8 text-center space-y-3">
          <h1 className="font-display text-[20px] font-bold text-[var(--ink)]">
            Livro não encontrado
          </h1>
          <p className="text-[14px] text-[var(--muted)]">
            {notFoundError ?? 'Este Livro pode ter sido excluído da sua Biblioteca.'}
          </p>
          <Link
            to="/biblioteca"
            className="soft-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-[13.5px]"
          >
            Voltar para Biblioteca
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-[820px]">
      {/* Barra superior com voltar + menu '...' */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/biblioteca"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Biblioteca</span>
        </Link>

        <div ref={menuContainerRef} className="relative">
          <button
            type="button"
            aria-label="Mais opções"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="w-9 h-9 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)] text-[var(--ink-2)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] grid place-items-center transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Ações do Livro"
              className="absolute right-0 mt-2 w-52 rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-[var(--shadow-card)] p-1.5 z-40"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmDeleteOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13.5px] font-semibold text-[var(--danger)] hover:bg-[var(--accent-tint)] transition-colors text-left cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Excluir Livro</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {feedback && <StatusBanner tone={feedback.tone} message={feedback.message} />}

      {/* Variante B: Cabeçalho horizontal compacto com pílulas independentes */}
      <section className="soft-card rounded-[22px] p-4 sm:p-6">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="w-[92px] sm:w-[114px] shrink-0">
            <BookCover
              title={book.title}
              authors={book.authors}
              coverUrl={book.coverUrl}
              coverSource={book.coverSource}
              size="md"
            />
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <h1 className="font-display text-[21px] sm:text-[24px] font-bold tracking-[-0.025em] leading-tight text-[var(--ink)] break-words">
                {book.title}
              </h1>
              <p className="text-[14px] text-[var(--muted)] mt-1">
                {book.authors.join(', ')}
              </p>
            </div>

            {/* Pílulas de Situação de posse e Estado de leitura estritamente independentes */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center">
                <label htmlFor="header-ownership" className="sr-only">
                  Situação de posse
                </label>
                <select
                  id="header-ownership"
                  aria-label="Situação de posse"
                  disabled={updatingStatus}
                  value={book.ownershipStatus}
                  onChange={(e) =>
                    void handleOwnershipChange(e.target.value as OwnershipStatus)
                  }
                  className={[
                    'px-3 py-1.5 rounded-full text-[12.5px] font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40 transition-colors',
                    OWNERSHIP_PILL_STYLE[book.ownershipStatus],
                  ].join(' ')}
                >
                  {OWNERSHIP_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {OWNERSHIP_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex items-center">
                <label htmlFor="header-reading" className="sr-only">
                  Estado de leitura
                </label>
                <select
                  id="header-reading"
                  aria-label="Estado de leitura"
                  disabled={updatingStatus}
                  value={book.readingStatus}
                  onChange={(e) =>
                    void handleReadingStatusChange(e.target.value as ReadingStatus)
                  }
                  className="px-3 py-1.5 rounded-full text-[12.5px] font-semibold border border-[var(--accent)]/25 bg-[var(--soft)] text-[var(--accent-dark)] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40 transition-colors"
                >
                  {READING_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {READING_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {book.formats.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {book.formats.map((format) => {
                  const Icon = FORMAT_ICONS[format];
                  return (
                    <span
                      key={format}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-medium bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)]"
                    >
                      <Icon className="w-3.5 h-3.5 text-[var(--muted)]" strokeWidth={2} />
                      <span>{BOOK_FORMAT_LABELS[format]}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Variante B: Abas internas */}
      <div
        role="tablist"
        aria-label="Seções da Ficha do Livro"
        className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sm)]"
      >
        {(
          [
            { key: 'resumo', label: 'Resumo & Avaliação' },
            { key: 'anotacoes', label: 'Anotações' },
            { key: 'detalhes', label: 'Detalhes' },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.key)}
              className={[
                'flex-1 px-3 py-2 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer',
                selected
                  ? 'bg-[var(--soft)] text-[var(--accent-dark)]'
                  : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--bg)]',
              ].join(' ')}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Conteúdo das abas */}
      {activeTab === 'resumo' && (
        <section className="soft-card rounded-[22px] p-5 sm:p-6 space-y-5">
          {book.genres.length > 0 && (
            <div className="space-y-2">
              <h2 className="font-display text-[14px] font-bold text-[var(--ink)]">Gêneros</h2>
              <div className="flex flex-wrap gap-1.5">
                {book.genres.map((genre) => (
                  <span
                    key={genre}
                    className="px-3 py-1 rounded-full text-[12.5px] font-medium bg-[var(--soft)]/80 text-[var(--accent-dark)]"
                  >
                    {genre}
                  </span>
                ))}
              </div>
            </div>
          )}

          {book.synopsis ? (
            <div className="space-y-1.5">
              <h2 className="font-display text-[14px] font-bold text-[var(--ink)]">Sinopse</h2>
              <p className="text-[14px] text-[var(--ink-2)] leading-relaxed whitespace-pre-line">
                {book.synopsis}
              </p>
            </div>
          ) : (
            <p className="text-[14px] text-[var(--muted)]">
              Nenhuma sinopse registrada ainda. Você pode adicionar informações na aba{' '}
              <button
                type="button"
                onClick={() => setActiveTab('detalhes')}
                className="font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
              >
                Detalhes
              </button>
              .
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[var(--border)] text-[13px]">
            <div>
              <div className="text-[11.5px] font-medium text-[var(--muted)]">Editora</div>
              <div className="font-semibold text-[var(--ink)] mt-0.5">
                {book.publisher ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-[11.5px] font-medium text-[var(--muted)]">Ano</div>
              <div className="font-semibold text-[var(--ink)] mt-0.5">
                {book.publishedYear ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-[11.5px] font-medium text-[var(--muted)]">Páginas</div>
              <div className="font-semibold text-[var(--ink)] mt-0.5">
                {book.totalPages ?? '—'}
              </div>
            </div>
            <div>
              <div className="text-[11.5px] font-medium text-[var(--muted)]">Idioma</div>
              <div className="font-semibold text-[var(--ink)] mt-0.5">
                {book.language ?? '—'}
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'anotacoes' && (
        <section className="soft-card rounded-[22px] p-6 sm:p-7 text-center space-y-2">
          <h2 className="font-display text-[16px] font-bold text-[var(--ink)]">
            Anotações em breve
          </h2>
          <p className="text-[14px] text-[var(--muted)] max-w-[44ch] mx-auto">
            O registro de Pensamentos e Citações vinculados a este Livro será habilitado na
            próxima entrega.
          </p>
        </section>
      )}

      {activeTab === 'detalhes' && (
        <form
          onSubmit={handleSaveDetails}
          noValidate
          className="soft-card rounded-[22px] p-5 sm:p-7 space-y-6"
        >
          <BookMetadataFields
            value={form}
            onChange={setForm}
            collapsibleDetails={false}
            idPrefix="edit-book"
          />

          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setForm(bookToFormState(book))}
              className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
            >
              Descartar alterações
            </button>

            <button
              type="submit"
              disabled={saving}
              className="soft-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[14px] cursor-pointer"
            >
              <Check className="w-4 h-4" strokeWidth={2.5} />
              <span>{saving ? 'Salvando...' : 'Salvar alterações'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Diálogo de confirmação explícita de exclusão */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
          onClick={() => {
            if (!deleting) setConfirmDeleteOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-book-dialog-title"
            className="soft-card w-full max-w-[430px] rounded-[24px] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h2
                id="delete-book-dialog-title"
                className="font-display text-[19px] font-bold text-[var(--ink)]"
              >
                Excluir Livro?
              </h2>
              <p className="text-[14px] text-[var(--muted)] leading-relaxed">
                Tem certeza que deseja excluir <strong className="text-[var(--ink)]">{book.title}</strong>?
                Esta ação remove permanentemente o Livro e todos os dados vinculados, incluindo
                Avaliação, Anotações e vínculos com Prateleiras.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2.5 rounded-xl text-[13.5px] font-display font-semibold bg-[var(--danger)] text-white hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {deleting ? 'Excluindo...' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
