import { ArrowLeft, BookCheck, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BOOK_FORMATS, BOOK_FORMAT_LABELS, type BookFormat } from '@shared/books';
import type {
  ExternalEdition,
  ExternalWork,
  SearchLangFilter,
} from '@shared/metadata';
import type { RecommendationCard } from '@shared/recommendations';
import {
  resolveRecommendationEditions,
  resolveRecommendationSynopsisOnDemand,
  type ResolvedRecommendationEditions,
} from '../lib/recommendation-editions';
import { BookCover } from './BookCover';
import { Dialog } from './Dialog';
import { EditionSelector, TitleAuthorShortcutFooter } from './EditionSelector';
import { FavoriteTogglePill } from './ReadingSummaryCards';
import { StarRatingInput } from './StarRatingInput';
import { StatusBanner } from './StatusBanner';

export interface RecommendationWishlistConfirmPayload {
  work: ExternalWork;
  edition: ExternalEdition;
  synopsis: string | null;
}

export interface RecommendationAlreadyReadConfirmPayload {
  work: ExternalWork;
  edition: ExternalEdition;
  synopsis: string | null;
  formats: BookFormat[];
  ratingHalfStars: number | null;
  isFavorite: boolean;
}

export interface RecommendationEditionModalProps {
  card: RecommendationCard;
  mode: 'wishlist' | 'already_read';
  busy: boolean;
  onClose: () => void;
  onConfirmWishlist?: (payload: RecommendationWishlistConfirmPayload) => Promise<void>;
  onConfirmAlreadyRead?: (payload: RecommendationAlreadyReadConfirmPayload) => Promise<void>;
  onSearchByTitleAuthor: (card: RecommendationCard) => void;
}

export function RecommendationEditionModal({
  card,
  mode,
  busy,
  onClose,
  onConfirmWishlist,
  onConfirmAlreadyRead,
  onSearchByTitleAuthor,
}: RecommendationEditionModalProps) {
  const [step, setStep] = useState<'edition' | 'review'>('edition');
  const [loading, setLoading] = useState(true);
  const [resolvingSynopsis, setResolvingSynopsis] = useState(false);
  const [resolved, setResolved] = useState<ResolvedRecommendationEditions | null>(null);
  const [lang, setLang] = useState<SearchLangFilter>('pt');
  const [selectedEditionId, setSelectedEditionId] = useState<string>('');
  const [chosenEdition, setChosenEdition] = useState<ExternalEdition | null>(null);
  const [formats, setFormats] = useState<BookFormat[]>([]);
  const [ratingHalfStars, setRatingHalfStars] = useState<number | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);

  const isBusy = busy || resolvingSynopsis;
  const titleId =
    mode === 'wishlist' ? 'recommendation-wishlist-modal-title' : 'already-read-modal-title';

  const requestIdRef = useRef(0);

  const loadEditions = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);

    const data = await resolveRecommendationEditions(card);
    if (requestId !== requestIdRef.current) return;
    setResolved(data);
    setLang(data.effectiveLang);
    const defaultEdition =
      (data.matchedIsbn
        ? data.editions.find((e) => e.isbn === data.matchedIsbn)
        : undefined) ?? data.editions[0];
    setSelectedEditionId(defaultEdition?.editionId ?? '');
    setLoading(false);
  }, [card]);

  useEffect(() => {
    setStep('edition');
    setChosenEdition(null);
    setFormats([]);
    setRatingHalfStars(null);
    setIsFavorite(false);

    void loadEditions();

    return () => {
      requestIdRef.current += 1;
    };
  }, [loadEditions]);

  function toggleFormat(format: BookFormat) {
    setFormats((prev) =>
      prev.includes(format) ? prev.filter((item) => item !== format) : [...prev, format],
    );
  }

  async function handleConfirmEdition(edition: ExternalEdition) {
    if (!resolved) return;

    if (mode === 'wishlist') {
      if (!onConfirmWishlist) return;
      setResolvingSynopsis(true);
      const synopsis = await resolveRecommendationSynopsisOnDemand(resolved.work, edition, card);
      setResolvingSynopsis(false);
      await onConfirmWishlist({
        work: resolved.work,
        edition,
        synopsis,
      });
      return;
    }

    setChosenEdition(edition);
    setFormats(edition.readingFormat ? [edition.readingFormat] : []);
    setStep('review');
  }

  async function handleConfirmAlreadyRead() {
    if (!resolved || !chosenEdition || !onConfirmAlreadyRead) return;
    setResolvingSynopsis(true);
    const synopsis = await resolveRecommendationSynopsisOnDemand(
      resolved.work,
      chosenEdition,
      card,
    );
    setResolvingSynopsis(false);
    await onConfirmAlreadyRead({
      work: resolved.work,
      edition: chosenEdition,
      synopsis,
      formats,
      ratingHalfStars,
      isFavorite,
    });
  }

  const emphasizeShortcut =
    Boolean(resolved?.isFallback) ||
    (resolved !== null && resolved.work.provider !== 'hardcover');

  const reviewAuthors =
    resolved && resolved.work.authors.length > 0 ? resolved.work.authors : card.authors;

  return (
    <Dialog
      titleId={titleId}
      busy={isBusy}
      sheetOnMobile
      onClose={onClose}
      dialogClassName={[
        'soft-card w-full rounded-t-[26px] sm:rounded-[24px] px-5 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto',
        step === 'edition' ? 'sm:max-w-[780px]' : 'sm:max-w-[460px]',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {step === 'review' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setStep('edition')}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4" />
              <span>Escolher Edição</span>
            </button>
          )}
          <h2
            id={titleId}
            className="font-display text-[20px] font-bold tracking-[-0.02em] text-[var(--ink)]"
          >
            {step === 'edition' ? 'Escolher Edição' : 'Avaliar (Já li)'}
          </h2>
          <p className="text-[13px] text-[var(--muted)] leading-snug">
            {step === 'edition'
              ? mode === 'wishlist'
                ? 'Escolha a Edição que deseja salvar na sua Lista de desejos.'
                : 'Escolha a Edição que você leu antes de registrar sua Avaliação.'
              : `${chosenEdition?.title || card.title} — ${reviewAuthors.join(', ')}`}
          </p>
        </div>

        <button
          type="button"
          aria-label="Fechar painel"
          disabled={isBusy}
          onClick={onClose}
          className="w-11 h-11 md:w-8 md:h-8 rounded-full bg-[var(--bg)] text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      {step === 'edition' ? (
        <EditionSelector
          showHeading={false}
          work={
            resolved?.work ?? {
              provider: card.externalProvider ?? card.externalRatingSource ?? 'hardcover',
              workId: card.externalWorkId ?? card.id,
              title: card.title,
              authors: card.authors,
              synopsis: card.synopsis,
              genres: card.genres,
              externalRating: card.externalRating,
              externalRatingsCount: card.externalRatingsCount,
              externalRatingSource: card.externalRatingSource,
              editionsCount: null,
            }
          }
          editions={resolved?.editions ?? []}
          lang={lang}
          onChangeLang={setLang}
          selectedEditionId={selectedEditionId}
          onSelectedEditionIdChange={setSelectedEditionId}
          matchIsbn={resolved?.matchedIsbn ?? null}
          loading={loading}
          busy={isBusy}
          confirmLabel={
            mode === 'wishlist' ? 'Salvar na Lista de desejos' : 'Continuar'
          }
          onConfirm={(edition) => void handleConfirmEdition(edition)}
          noticeBanner={
            resolved?.notice ? (
              <StatusBanner
                tone="info"
                message={resolved.notice}
                action={
                  resolved.degraded ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void loadEditions()}
                      className="min-h-[44px] md:min-h-0 px-3.5 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Tentar novamente
                    </button>
                  ) : undefined
                }
              />
            ) : undefined
          }
          footer={
            <TitleAuthorShortcutFooter
              emphasize={emphasizeShortcut}
              message={
                resolved?.isFallback
                  ? 'Quer ver outras Edições disponíveis para este Livro?'
                  : 'Não encontrou a Edição que procura?'
              }
              disabled={isBusy}
              onAction={() => onSearchByTitleAuthor(card)}
            />
          }
        />
      ) : (
        <div className="space-y-4">
          {chosenEdition && (
            <div className="rounded-[16px] bg-[var(--bg)] border border-[var(--border)] p-3 flex items-center gap-3">
              <div className="w-[46px] shrink-0">
                <BookCover
                  title={chosenEdition.title}
                  authors={reviewAuthors}
                  coverUrl={chosenEdition.coverUrl}
                  coverSource={chosenEdition.coverUrl ? 'external' : 'typographic'}
                  compact
                />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-[14px] font-bold text-[var(--ink)] truncate">
                  {chosenEdition.title}
                </p>
                <p className="text-[12px] text-[var(--muted)] truncate">
                  {[
                    chosenEdition.publisher,
                    chosenEdition.publishedYear !== null
                      ? String(chosenEdition.publishedYear)
                      : null,
                    chosenEdition.isbn ? `ISBN ${chosenEdition.isbn}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold bg-[var(--acervo-bg)] text-[var(--acervo-fg)]">
              <BookCheck aria-hidden="true" className="w-3.5 h-3.5" />
              Estado de leitura: Lido
            </span>
            <span className="inline-flex items-center rounded-full px-2.5 py-1 font-semibold bg-[var(--naopossuo-bg)] text-[var(--naopossuo-fg)]">
              Situação de posse: Não possuo
            </span>
          </div>

          <div className="space-y-1.5">
            <p className="text-[12px] font-semibold text-[var(--ink-2)]">
              Formato (opcional)
            </p>
            <div className="flex flex-wrap gap-2">
              {BOOK_FORMATS.map((fmt) => {
                const selected = formats.includes(fmt);
                return (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={selected}
                    disabled={isBusy}
                    onClick={() => toggleFormat(fmt)}
                    className={[
                      'min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-full text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-50',
                      selected
                        ? 'bg-[var(--accent)] text-[var(--surface)]'
                        : 'bg-[var(--soft)] text-[var(--ink-2)] hover:bg-[var(--soft-hover)]',
                    ].join(' ')}
                  >
                    {BOOK_FORMAT_LABELS[fmt]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <p className="text-[12px] font-semibold text-[var(--ink-2)] mb-1.5">
                Avaliação (opcional)
              </p>
              <StarRatingInput
                value={ratingHalfStars}
                onChange={setRatingHalfStars}
                disabled={isBusy}
                ariaLabel={`Avaliação em estrelas para ${chosenEdition?.title || card.title}`}
              />
            </div>

            <div className="pt-1">
              <FavoriteTogglePill
                isFavorite={isFavorite}
                disabled={isBusy}
                onClick={() => setIsFavorite((prev) => !prev)}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setStep('edition')}
              className="min-h-[44px] md:min-h-0 px-4 py-2.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-50"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleConfirmAlreadyRead()}
              className="soft-btn-primary min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
            >
              {isBusy ? 'Salvando...' : 'Salvar como Lido'}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
