import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Gauge,
  Heart,
  MoreHorizontal,
  PenLine,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ABANDONMENT_REASON_LABELS,
  BOOK_FORMAT_LABELS,
  OWNERSHIP_STATUSES,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUSES,
  READING_STATUS_LABELS,
  canFavoriteReadingStatus,
  canRateReadingStatus,
  formatHalfStars,
  getLocalTodayIsoDate,
  hasEvaluationOrFavorite,
  type AbandonmentReason,
  type Book,
  type OwnershipStatus,
  type ReadingStatus,
  type UpdateBookInput,
} from '@shared/books';
import { BookCover } from '../components/BookCover';
import {
  BookMetadataFields,
  bookToFormState,
  parseBookFormState,
  type BookFormState,
} from '../components/BookMetadataFields';
import { ProgressRing } from '../components/ProgressRing';
import {
  AbandonmentModal,
  ClosureModal,
  ConfirmResetModal,
  ProgressModal,
} from '../components/ReadingTransitionModals';
import { StarRatingInput } from '../components/StarRatingInput';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { FORMAT_ICONS, OWNERSHIP_PILL_STYLE } from '../lib/book-ui';
import { deleteBook, fetchBootstrap, updateBook } from '../lib/books-api';

type DetailTab = 'resumo' | 'anotacoes' | 'detalhes';
type ActiveModal = 'progress' | 'closure' | 'abandonment' | 'confirm-reset' | null;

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
  const [impressionDraft, setImpressionDraft] = useState('');
  const [activeTab, setActiveTab] = useState<DetailTab>('resumo');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [rereadDateSuggestion, setRereadDateSuggestion] = useState(false);

  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [updatingBook, setUpdatingBook] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(
    locationState?.statusMessage
      ? { tone: 'success', message: locationState.statusMessage }
      : null,
  );

  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const evaluationSectionRef = useRef<HTMLElement | null>(null);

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
      const result = await fetchBootstrap();
      if (!active) return;
      if (!result.ok) {
        setNotFoundError(result.message);
        setLoading(false);
        return;
      }
      const found = result.data.books.find((item) => item.id === id);
      if (!found) {
        setNotFoundError('Livro não encontrado.');
      } else {
        setBook(found);
        setForm(bookToFormState(found));
        setImpressionDraft(found.impressionText ?? '');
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

  function applyUpdatedBook(updated: Book) {
    setBook(updated);
    setImpressionDraft(updated.impressionText ?? '');
    setForm((prev) =>
      prev
        ? {
            ...prev,
            ownershipStatus: updated.ownershipStatus,
            readingStatus: updated.readingStatus,
          }
        : bookToFormState(updated),
    );
  }

  async function patchCurrentBook(
    patch: UpdateBookInput,
    successMessage?: string,
  ): Promise<Book | null> {
    if (!book) return null;
    setUpdatingBook(true);
    setFeedback(null);
    const result = await updateBook(book.id, patch);
    setUpdatingBook(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return null;
    }

    applyUpdatedBook(result.data);
    if (successMessage) {
      setFeedback({ tone: 'success', message: successMessage });
    }
    return result.data;
  }

  async function handleOwnershipChange(next: OwnershipStatus) {
    if (!book || next === book.ownershipStatus) return;
    await patchCurrentBook(
      { ownershipStatus: next },
      `Situação de posse atualizada para ${OWNERSHIP_STATUS_LABELS[next]}.`,
    );
  }

  async function handleReadingStatusChange(next: ReadingStatus) {
    if (!book || next === book.readingStatus) return;

    const prev = book.readingStatus;
    const today = getLocalTodayIsoDate();

    // Qualquer -> Não iniciado: pede confirmação se houver Avaliação ou Favorito
    if (next === 'nao_iniciado' && hasEvaluationOrFavorite(book)) {
      setActiveModal('confirm-reset');
      return;
    }

    setRereadDateSuggestion(false);

    if (next === 'lido') {
      const patch: UpdateBookInput = {
        readingStatus: 'lido',
        ...(book.finishedAt === null ? { finishedAt: today } : {}),
      };
      const updated = await patchCurrentBook(
        patch,
        'Leitura marcada como Lido (100%).',
      );
      if (updated) {
        setActiveModal('closure');
      }
      return;
    }

    if (next === 'abandonado') {
      const updated = await patchCurrentBook(
        { readingStatus: 'abandonado' },
        'Livro marcado como Abandonado com Progresso de leitura preservado.',
      );
      if (updated) {
        setActiveModal('abandonment');
      }
      return;
    }

    if (next === 'lendo') {
      const patch: UpdateBookInput = {
        readingStatus: 'lendo',
        ...(book.startedAt === null ? { startedAt: today } : {}),
      };
      let message = 'Estado de leitura atualizado para Lendo.';
      if (prev === 'lido') {
        message = 'Releitura iniciada: progresso zerado, Avaliação e Favorito mantidos.';
      } else if (prev === 'abandonado') {
        message = 'Leitura retomada: progresso preservado e Motivo de abandono limpo.';
      }
      const updated = await patchCurrentBook(patch, message);
      if (updated && prev === 'lido' && updated.startedAt !== today) {
        setRereadDateSuggestion(true);
      }
      return;
    }

    if (next === 'nao_iniciado') {
      await patchCurrentBook(
        { readingStatus: 'nao_iniciado' },
        'Estado de leitura atualizado para Não iniciado.',
      );
      return;
    }

    await patchCurrentBook(
      { readingStatus: next },
      `Estado de leitura atualizado para ${READING_STATUS_LABELS[next]}.`,
    );
  }

  async function handleConfirmResetToNotStarted() {
    const updated = await patchCurrentBook(
      { readingStatus: 'nao_iniciado' },
      'Livro voltou para Não iniciado. Avaliação, Favorito e progresso foram limpos.',
    );
    if (updated) {
      setRereadDateSuggestion(false);
      setActiveModal(null);
    }
  }

  async function handleToggleFavorite() {
    if (!book || !canFavoriteReadingStatus(book.readingStatus)) return;
    const next = !book.isFavorite;
    await patchCurrentBook(
      { isFavorite: next },
      next ? 'Livro marcado como Favorito.' : 'Livro removido dos Favoritos.',
    );
  }

  async function handleSaveProgress(patch: {
    currentPage?: number;
    progressPercent?: number;
  }) {
    const updated = await patchCurrentBook(
      patch,
      'Progresso de leitura atualizado.',
    );
    if (updated) {
      setActiveModal(null);
    }
  }

  async function handleMarkAsReadFromProgress() {
    if (!book) return;
    setActiveModal(null);
    await handleReadingStatusChange('lido');
  }

  async function handleSaveClosure(patch: {
    ratingHalfStars: number | null;
    isFavorite: boolean;
    impressionText: string | null;
    finishedAt: string | null;
  }) {
    const updated = await patchCurrentBook(patch, 'Fechamento da leitura salvo.');
    if (updated) {
      setActiveModal(null);
    }
  }

  async function handleSaveAbandonment(patch: {
    abandonmentReason: AbandonmentReason | null;
    abandonmentNote: string | null;
    ratingHalfStars: number | null;
  }) {
    const updated = await patchCurrentBook(patch, 'Motivo de abandono salvo.');
    if (updated) {
      setActiveModal(null);
    }
  }

  async function handleRatingChange(next: number | null) {
    if (!book || !canRateReadingStatus(book.readingStatus)) return;
    await patchCurrentBook(
      { ratingHalfStars: next },
      next === null
        ? 'Pontuação em estrelas removida.'
        : `Avaliação atualizada para ${formatHalfStars(next)} estrelas.`,
    );
  }

  async function handleSaveImpression() {
    if (!book || !canRateReadingStatus(book.readingStatus)) return;
    const normalized = impressionDraft.trim() ? impressionDraft.trim() : null;
    await patchCurrentBook(
      { impressionText: normalized },
      normalized ? 'Impressão geral salva.' : 'Impressão geral removida.',
    );
  }

  async function handleDateChange(field: 'startedAt' | 'finishedAt', value: string | null) {
    const label = field === 'startedAt' ? 'Data de início' : 'Data de término';
    const updated = await patchCurrentBook(
      { [field]: value },
      value ? `${label} atualizada.` : `${label} removida.`,
    );
    if (updated && field === 'startedAt') {
      setRereadDateSuggestion(false);
    }
  }

  function handleQuickEvaluate() {
    setActiveTab('resumo');
    requestAnimationFrame(() => {
      evaluationSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
    setImpressionDraft(result.data.impressionText ?? '');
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

  const canRate = canRateReadingStatus(book.readingStatus);
  const canFavorite = canFavoriteReadingStatus(book.readingStatus);
  const canUpdateProgress = book.readingStatus !== 'nao_iniciado';
  const showHundredPercentShortcut =
    book.readingStatus === 'lendo' && book.progressPercent === 100;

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

      {/* Variante B: Cabeçalho horizontal compacto com Favorito, pílulas independentes e faixa de ações rápidas */}
      <section aria-label="Cabeçalho do Livro" className="soft-card rounded-[22px] p-4 sm:p-6 space-y-4">
        <div className="flex items-start gap-4 sm:gap-5">
          <div className="w-[92px] sm:w-[114px] shrink-0">
            <BookCover
              title={book.title}
              authors={book.authors}
              coverUrl={book.coverUrl}
              coverSource={book.coverSource}
            />
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h1 className="font-display text-[21px] sm:text-[24px] font-bold tracking-[-0.025em] leading-tight text-[var(--ink)] break-words">
                  {book.title}
                </h1>
                <p className="text-[14px] text-[var(--muted)] mt-1">
                  {book.authors.join(', ')}
                </p>
              </div>

              <button
                type="button"
                aria-label="Favorito"
                aria-pressed={book.isFavorite}
                disabled={!canFavorite || updatingBook}
                title={
                  canFavorite
                    ? book.isFavorite
                      ? 'Remover dos Favoritos'
                      : 'Marcar como Favorito'
                    : 'Favorito disponível em Lendo, Pausado ou Lido'
                }
                onClick={() => void handleToggleFavorite()}
                className={[
                  'w-10 h-10 rounded-full border grid place-items-center shrink-0 transition-colors',
                  canFavorite
                    ? book.isFavorite
                      ? 'bg-[var(--accent-tint)] border-[var(--accent)]/35 text-[var(--accent)] cursor-pointer'
                      : 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--accent)] cursor-pointer'
                    : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted-soft)] opacity-55 cursor-not-allowed',
                ].join(' ')}
              >
                <Heart
                  className="w-4.5 h-4.5"
                  fill={book.isFavorite ? 'var(--accent)' : 'none'}
                  strokeWidth={2.1}
                />
              </button>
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
                  disabled={updatingBook}
                  value={book.ownershipStatus}
                  onChange={(e) => {
                    void handleOwnershipChange(e.target.value as OwnershipStatus);
                  }}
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
                  disabled={updatingBook}
                  value={book.readingStatus}
                  onChange={(e) => {
                    void handleReadingStatusChange(e.target.value as ReadingStatus);
                  }}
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

        {/* Faixa de ações rápidas (Variante B) */}
        <div
          aria-label="Ações rápidas"
          className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border)]"
        >
          <button
            type="button"
            disabled={!canUpdateProgress || updatingBook}
            title={
              canUpdateProgress
                ? 'Atualizar Progresso de leitura'
                : 'Inicie a leitura para atualizar o Progresso de leitura'
            }
            onClick={() => setActiveModal('progress')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Gauge className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {canUpdateProgress ? `${book.progressPercent}% · Progresso` : 'Progresso'}
            </span>
          </button>

          <button
            type="button"
            disabled={!canRate}
            title={
              canRate
                ? 'Registrar ou editar Avaliação'
                : 'Inicie a leitura para avaliar este Livro'
            }
            onClick={handleQuickEvaluate}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Star
              className="w-4 h-4 shrink-0"
              fill={book.ratingHalfStars ? 'var(--star)' : 'none'}
              stroke={book.ratingHalfStars ? 'var(--star)' : 'currentColor'}
            />
            <span className="truncate">
              {book.ratingHalfStars ? `★ ${formatHalfStars(book.ratingHalfStars)}` : 'Avaliar'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('anotacoes')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--soft)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
          >
            <PenLine className="w-4 h-4 shrink-0" />
            <span className="truncate">Anotar</span>
          </button>
        </div>
      </section>

      {/* Atalho direto para marcar como Lido quando atingir 100% em Lendo */}
      {showHundredPercentShortcut && (
        <section
          aria-label="Atalho para concluir leitura"
          className="rounded-[20px] bg-[var(--accent-tint)] border border-[var(--accent)]/25 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <p className="font-display text-[14.5px] font-bold text-[var(--accent-dark)]">
              Você chegou a 100% da leitura!
            </p>
            <p className="text-[13px] text-[var(--ink-2)] mt-0.5">
              Quer marcar este Livro como Lido e registrar sua Avaliação?
            </p>
          </div>
          <button
            type="button"
            disabled={updatingBook}
            onClick={() => void handleReadingStatusChange('lido')}
            className="soft-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Marcar como Lido</span>
          </button>
        </section>
      )}

      {/* Sugestão leve para atualizar data de início na releitura (Lido -> Lendo) */}
      {rereadDateSuggestion && book.readingStatus === 'lendo' && (
        <section
          aria-label="Sugestão de data de início da releitura"
          className="rounded-[20px] bg-[var(--surface)] border border-[var(--accent)]/25 shadow-[var(--shadow-sm)] p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-0.5">
            <p className="font-display text-[14px] font-bold text-[var(--ink)]">
              Atualizar data de início para a releitura?
            </p>
            <p className="text-[13px] text-[var(--muted)]">
              A data de início atual está em <strong>{book.startedAt}</strong>. Você pode
              atualizá-la para hoje ou mantê-la como está.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={updatingBook}
              onClick={() => setRereadDateSuggestion(false)}
              className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--soft)] cursor-pointer"
            >
              Manter data atual
            </button>
            <button
              type="button"
              disabled={updatingBook}
              onClick={() => void handleDateChange('startedAt', getLocalTodayIsoDate())}
              className="soft-btn-primary px-3.5 py-1.5 text-[12.5px] cursor-pointer"
            >
              Atualizar para hoje
            </button>
          </div>
        </section>
      )}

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
        <div className="space-y-4">
          {/* Card de Progresso de leitura, Motivo de abandono e Datas */}
          <section className="soft-card rounded-[22px] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <ProgressRing percent={book.progressPercent} size={58} strokeWidth={4.5} />
                <div>
                  <h2 className="font-display text-[15px] font-bold text-[var(--ink)]">
                    Progresso de leitura
                  </h2>
                  <p className="text-[13.5px] text-[var(--muted)] mt-0.5">
                    {book.totalPages !== null && book.totalPages > 0 ? (
                      book.currentPage !== null ? (
                        <>
                          Página <strong className="text-[var(--ink)]">{book.currentPage}</strong>{' '}
                          de {book.totalPages} ({book.progressPercent}%)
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

              {canUpdateProgress && (
                <button
                  type="button"
                  disabled={updatingBook}
                  onClick={() => setActiveModal('progress')}
                  className="px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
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
                  disabled={updatingBook}
                  onClick={() => setActiveModal('abandonment')}
                  className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--soft)] transition-colors cursor-pointer shrink-0"
                >
                  Editar motivo
                </button>
              </div>
            )}

            {/* Datas de início e término (sempre editáveis e removíveis) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[var(--border)]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="reading-started-at"
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ink-2)]"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[var(--muted)]" />
                    <span>Data de início</span>
                  </label>
                  {book.startedAt && (
                    <button
                      type="button"
                      disabled={updatingBook}
                      aria-label="Limpar data de início"
                      onClick={() => void handleDateChange('startedAt', null)}
                      className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Limpar</span>
                    </button>
                  )}
                </div>
                <input
                  id="reading-started-at"
                  type="date"
                  disabled={updatingBook}
                  value={book.startedAt ?? ''}
                  onChange={(e) => {
                    const next = e.target.value.trim() || null;
                    void handleDateChange('startedAt', next);
                  }}
                  className="soft-input"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="reading-finished-at"
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ink-2)]"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[var(--muted)]" />
                    <span>Data de término</span>
                  </label>
                  {book.finishedAt && (
                    <button
                      type="button"
                      disabled={updatingBook}
                      aria-label="Limpar data de término"
                      onClick={() => void handleDateChange('finishedAt', null)}
                      className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Limpar</span>
                    </button>
                  )}
                </div>
                <input
                  id="reading-finished-at"
                  type="date"
                  disabled={updatingBook}
                  value={book.finishedAt ?? ''}
                  onChange={(e) => {
                    const next = e.target.value.trim() || null;
                    void handleDateChange('finishedAt', next);
                  }}
                  className="soft-input"
                />
              </div>
            </div>
          </section>

          {/* Card de Sua Avaliação & Favorito */}
          <section
            ref={evaluationSectionRef}
            aria-label="Sua Avaliação"
            className="soft-card rounded-[22px] p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[15px] font-bold text-[var(--ink)]">
                Sua Avaliação
              </h2>

              {canFavorite ? (
                <button
                  type="button"
                  disabled={updatingBook}
                  aria-pressed={book.isFavorite}
                  onClick={() => void handleToggleFavorite()}
                  className={[
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors cursor-pointer',
                    book.isFavorite
                      ? 'bg-[var(--accent-tint)] text-[var(--accent-dark)] border-[var(--accent)]/35'
                      : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]',
                  ].join(' ')}
                >
                  <Heart
                    className="w-3.5 h-3.5"
                    fill={book.isFavorite ? 'var(--accent)' : 'none'}
                    stroke={book.isFavorite ? 'var(--accent)' : 'currentColor'}
                  />
                  <span>{book.isFavorite ? 'Favorito' : 'Favoritar'}</span>
                </button>
              ) : (
                <span className="text-[12px] text-[var(--muted)]">
                  Favorito indisponível em {READING_STATUS_LABELS[book.readingStatus]}
                </span>
              )}
            </div>

            {canRate ? (
              <div className="space-y-4">
                <StarRatingInput
                  value={book.ratingHalfStars}
                  onChange={(next) => void handleRatingChange(next)}
                  disabled={updatingBook}
                />

                <div className="space-y-2">
                  <label
                    htmlFor="book-impression-text"
                    className="block text-[12.5px] font-semibold text-[var(--ink-2)]"
                  >
                    Impressão geral (100% privada)
                  </label>
                  <textarea
                    id="book-impression-text"
                    rows={3}
                    disabled={updatingBook}
                    value={impressionDraft}
                    onChange={(e) => setImpressionDraft(e.target.value)}
                    placeholder="O que ficou desse Livro para você?"
                    className="soft-input resize-y"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {book.impressionText && (
                      <button
                        type="button"
                        disabled={updatingBook}
                        onClick={() => {
                          setImpressionDraft('');
                          void patchCurrentBook(
                            { impressionText: null },
                            'Impressão geral removida.',
                          );
                        }}
                        className="px-3.5 py-2 rounded-xl text-[12.5px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] transition-colors cursor-pointer"
                      >
                        Limpar impressão
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={
                        updatingBook ||
                        (impressionDraft.trim() || null) === (book.impressionText ?? null)
                      }
                      onClick={() => void handleSaveImpression()}
                      className="px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      Salvar impressão
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[13.5px] text-[var(--muted)] leading-relaxed">
                A Avaliação e o Favorito ficam disponíveis assim que você iniciar a leitura deste
                Livro.
              </p>
            )}
          </section>

          {/* Card de Resumo (Gêneros, Sinopse e ficha técnica) */}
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
        </div>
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

      {/* Painéis acolhedores de Progresso e Transições */}
      {activeModal === 'progress' && (
        <ProgressModal
          book={book}
          busy={updatingBook}
          onClose={() => setActiveModal(null)}
          onSaveProgress={handleSaveProgress}
          onMarkAsRead={handleMarkAsReadFromProgress}
        />
      )}

      {activeModal === 'closure' && (
        <ClosureModal
          book={book}
          busy={updatingBook}
          onSkip={() => setActiveModal(null)}
          onSave={handleSaveClosure}
        />
      )}

      {activeModal === 'abandonment' && (
        <AbandonmentModal
          book={book}
          busy={updatingBook}
          onSkip={() => setActiveModal(null)}
          onSave={handleSaveAbandonment}
        />
      )}

      {activeModal === 'confirm-reset' && (
        <ConfirmResetModal
          bookTitle={book.title}
          busy={updatingBook}
          onCancel={() => setActiveModal(null)}
          onConfirm={handleConfirmResetToNotStarted}
        />
      )}

      {/* Diálogo de confirmação explícita de exclusão */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 backdrop-blur-[2px] p-4"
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
                Tem certeza que deseja excluir{' '}
                <strong className="text-[var(--ink)]">{book.title}</strong>? Esta ação remove
                permanentemente o Livro e todos os dados vinculados, incluindo Avaliação,
                Anotações e vínculos com Prateleiras.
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
