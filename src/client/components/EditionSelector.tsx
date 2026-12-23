import { ArrowLeft, ArrowRight, Barcode, Check, Search, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  formatAudioDuration,
  formatEditionLanguageDisplay,
  normalizeEditionFormat,
  selectAndRankEditions,
} from '@shared/editions';
import {
  formatMetadataProviderLabel,
  normalizeIsbn,
  PORTUGUESE_LANGUAGE_LABEL,
  type ExternalEdition,
  type ExternalWork,
  type SearchLangFilter,
} from '@shared/metadata';
import { BookCover } from './BookCover';
import { ExternalRatingBadge, SearchLanguageToggle } from './ExternalBookResultCard';
import { StatusBanner } from './StatusBanner';

export function formatEditionPrimaryLine(edition: ExternalEdition): string {
  const parts: string[] = [];
  if (edition.publisher) parts.push(edition.publisher);
  if (edition.publishedYear !== null) parts.push(String(edition.publishedYear));
  if (edition.totalPages !== null && edition.totalPages > 0) {
    parts.push(`${edition.totalPages.toLocaleString('pt-BR')} p.`);
  } else {
    const duration = formatAudioDuration(edition.audioSeconds);
    if (duration) parts.push(duration);
  }
  const languageLabel = formatEditionLanguageDisplay(edition);
  if (languageLabel) parts.push(languageLabel);
  return parts.join(' · ');
}

export function formatEditionSecondaryParts(edition: ExternalEdition): string[] {
  const parts: string[] = [];
  if (edition.isbn) parts.push(`ISBN ${edition.isbn}`);
  const formatLabel = normalizeEditionFormat(edition.editionFormat, edition.readingFormat);
  if (formatLabel) parts.push(formatLabel);
  if (edition.usersCount !== null && edition.usersCount > 0) {
    parts.push(
      edition.usersCount === 1
        ? '1 leitor'
        : `${edition.usersCount.toLocaleString('pt-BR')} leitores`,
    );
  }
  return parts;
}

function EditionBadge({ edition }: { edition: ExternalEdition }) {
  if (edition.matchesIsbn) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--ink)] text-[var(--surface)] border border-[var(--ink)]">
        <Barcode aria-hidden="true" className="w-3 h-3" />
        <span>Corresponde ao ISBN</span>
      </span>
    );
  }
  if (edition.isRecommended) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] border border-[var(--accent)]/25">
        <Sparkles aria-hidden="true" className="w-3 h-3" />
        <span>Recomendada</span>
      </span>
    );
  }
  return null;
}

export function shouldEmphasizeTitleAuthorShortcut(
  work: ExternalWork,
  editions: readonly ExternalEdition[],
): boolean {
  if (work.provider !== 'hardcover') return true;
  if (work.externalRatingsCount === 0 && (work.editionsCount ?? editions.length) <= 2) {
    return true;
  }
  if (work.externalRating === null) return true;
  if (!work.synopsis && editions.length <= 1) return true;
  return false;
}

export interface TitleAuthorShortcutFooterProps {
  emphasize: boolean;
  message: string;
  onAction: () => void;
  disabled?: boolean;
  buttonLabel?: string;
}

export function TitleAuthorShortcutFooter({
  emphasize,
  message,
  onAction,
  disabled = false,
  buttonLabel = 'Buscar esta Obra por título e Autor',
}: TitleAuthorShortcutFooterProps) {
  return (
    <div
      className={[
        'rounded-[20px] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
        emphasize
          ? 'bg-[var(--soft)] border border-[var(--border-strong)]'
          : 'bg-[var(--surface)] border border-[var(--border)]',
      ].join(' ')}
    >
      <p className="text-[13px] text-[var(--ink-2)]">{message}</p>
      <button
        type="button"
        disabled={disabled}
        onClick={onAction}
        className={[
          'inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold transition-colors shrink-0 cursor-pointer disabled:opacity-50',
          emphasize
            ? 'bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--bg)]'
            : 'bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)]',
        ].join(' ')}
      >
        <Search aria-hidden="true" className="w-3.5 h-3.5" />
        <span>{buttonLabel}</span>
      </button>
    </div>
  );
}

export interface EditionSelectorProps {
  work: ExternalWork;
  editions: readonly ExternalEdition[];
  lang: SearchLangFilter;
  onChangeLang: (next: SearchLangFilter) => void;
  onConfirm: (edition: ExternalEdition) => void;
  onBack?: () => void;
  backLabel?: string;
  confirmLabel?: string;
  busy?: boolean;
  loading?: boolean;
  showHeading?: boolean;
  matchIsbn?: string | null;
  effectiveIsbnOverride?: string | null;
  headerAction?: ReactNode;
  topBanner?: ReactNode;
  noticeBanner?: ReactNode;
  inlineControls?: ReactNode;
  footer?: ReactNode;
  selectedEditionId?: string;
  onSelectedEditionIdChange?: (editionId: string) => void;
}

export function EditionSelector({
  work,
  editions,
  lang,
  onChangeLang,
  onConfirm,
  onBack,
  backLabel = 'Voltar para busca',
  confirmLabel = 'Continuar',
  busy = false,
  loading = false,
  showHeading = true,
  matchIsbn = null,
  effectiveIsbnOverride = null,
  headerAction,
  topBanner,
  noticeBanner,
  inlineControls,
  footer,
  selectedEditionId,
  onSelectedEditionIdChange,
}: EditionSelectorProps) {
  const ranked = useMemo(
    () =>
      selectAndRankEditions(editions, {
        lang,
        matchIsbn,
        defaultPhysicalEditionId: work.defaultPhysicalEditionId,
        defaultCoverEditionId: work.defaultCoverEditionId,
      }),
    [editions, lang, matchIsbn, work.defaultCoverEditionId, work.defaultPhysicalEditionId],
  );

  const visibleEditions = ranked.editions;
  const [internalSelectedId, setInternalSelectedId] = useState<string>(
    visibleEditions[0]?.editionId ?? '',
  );
  const currentSelectedId = selectedEditionId ?? internalSelectedId;

  function setSelected(nextId: string) {
    if (onSelectedEditionIdChange) {
      onSelectedEditionIdChange(nextId);
    } else {
      setInternalSelectedId(nextId);
    }
  }

  useEffect(() => {
    if (visibleEditions.length === 0) return;
    if (!visibleEditions.some((e) => e.editionId === currentSelectedId)) {
      const nextDefault = visibleEditions[0]!.editionId;
      if (onSelectedEditionIdChange) {
        onSelectedEditionIdChange(nextDefault);
      } else {
        setInternalSelectedId(nextDefault);
      }
    }
  }, [currentSelectedId, onSelectedEditionIdChange, visibleEditions]);

  const selectedEdition =
    visibleEditions.find((e) => e.editionId === currentSelectedId) ?? visibleEditions[0] ?? null;

  const providerLabel = formatMetadataProviderLabel(work.provider);
  const effectiveIsbn = effectiveIsbnOverride ?? selectedEdition?.isbn ?? null;
  const isbnPreserved =
    Boolean(effectiveIsbnOverride) &&
    normalizeIsbn(selectedEdition?.isbn) !== normalizeIsbn(effectiveIsbnOverride);
  const selectedFormatLabel = selectedEdition
    ? normalizeEditionFormat(selectedEdition.editionFormat, selectedEdition.readingFormat)
    : null;

  const hasPortugueseEditions = editions.some(
    (e) => e.language === PORTUGUESE_LANGUAGE_LABEL,
  );
  const fellBackMessage =
    matchIsbn && hasPortugueseEditions
      ? 'O ISBN informado corresponde a uma Edição em outro idioma. Exibindo todos os idiomas.'
      : 'Não encontramos Edições em português para esta Obra. Exibindo todos os idiomas.';

  const showLanguageToggle =
    !loading &&
    editions.length > 1 &&
    hasPortugueseEditions &&
    ranked.hasOtherLanguages;

  return (
    <div className="space-y-5 max-w-[760px]">
      {showHeading && (
        <header className="space-y-2">
          {(onBack || headerAction) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
                >
                  <ArrowLeft aria-hidden="true" className="w-4 h-4" />
                  <span>{backLabel}</span>
                </button>
              ) : (
                <span />
              )}
              {headerAction}
            </div>
          )}

          <div>
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
              Escolher Edição
            </h1>
            <p className="text-[14px] text-[var(--muted)] mt-1">
              Escolha a Edição que melhor corresponde ao seu Livro para preencher os dados.
            </p>
          </div>
        </header>
      )}

      {topBanner}

      {/* Cabeçalho da Obra */}
      <section
        aria-label="Resumo da Obra"
        className="soft-card rounded-[22px] p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="font-display text-[20px] font-bold leading-snug text-[var(--ink)] break-words">
              {work.title}
            </h2>
            <p className="text-[14px] text-[var(--muted)]">
              {work.authors.length > 0 ? work.authors.join(', ') : 'Autor não informado'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {work.externalRating !== null ? (
              <ExternalRatingBadge
                rating={work.externalRating}
                count={work.externalRatingsCount}
                source={work.externalRatingSource}
                showSource
                size="sm"
              />
            ) : providerLabel ? (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)]">
                Fonte: {providerLabel}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {showLanguageToggle ? (
            <SearchLanguageToggle
              value={ranked.effectiveLang}
              onChange={onChangeLang}
              ariaLabel="Idioma das Edições"
              compact
            />
          ) : (
            <span />
          )}

          {!loading && (
            <span className="text-[12px] font-medium text-[var(--muted)] tabular-nums">
              {visibleEditions.length === 1
                ? '1 Edição listada'
                : `${visibleEditions.length} Edições listadas`}
            </span>
          )}
        </div>

        {inlineControls}
      </section>

      {noticeBanner}

      {!loading && !noticeBanner && ranked.fellBackToAll && (
        <StatusBanner tone="info" message={fellBackMessage} />
      )}

      {!loading && !noticeBanner && ranked.allEditionsEmpty && visibleEditions.length > 0 && (
        <StatusBanner
          tone="info"
          message="As Edições disponíveis estão com dados incompletos (sem capa, ISBN ou editora). Você ainda pode continuar e complementar manualmente."
        />
      )}

      {loading ? (
        <div aria-busy="true" className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="soft-card rounded-[20px] p-4 flex items-start gap-4 animate-pulse"
            >
              <div className="w-[54px] sm:w-[62px] aspect-[2/3] rounded-[var(--radius-cover)] bg-[var(--soft)] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-24 rounded bg-[var(--soft)]" />
                <div className="h-4 w-2/3 rounded bg-[var(--soft)]" />
                <div className="h-3.5 w-1/2 rounded bg-[var(--soft)]/70" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Caixa Edição escolhida acima da lista (sem barra sticky) */}
          {selectedEdition && (
            <section
              aria-label="Edição escolhida"
              className="soft-card rounded-[20px] p-4 sm:px-5 border-[var(--accent)]/40 bg-gradient-to-br from-[var(--surface)] to-[var(--accent-tint)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--accent-dark)]">
                  Edição escolhida
                </p>
                <p className="font-display text-[15px] font-bold text-[var(--ink)] truncate">
                  {selectedEdition.title}
                  {selectedEdition.publisher ? ` · ${selectedEdition.publisher}` : ''}
                </p>
                <p className="text-[12px] text-[var(--muted)] tabular-nums truncate">
                  {effectiveIsbn ? (
                    <>
                      ISBN {effectiveIsbn}
                      {isbnPreserved ? ' (informado preservado)' : ''}
                    </>
                  ) : (
                    'Sem ISBN'
                  )}
                  {selectedFormatLabel ? ` · ${selectedFormatLabel}` : ''}
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm(selectedEdition)}
                className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[14px] shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span>{busy ? 'Carregando...' : confirmLabel}</span>
                {!busy && <ArrowRight aria-hidden="true" className="w-4 h-4" strokeWidth={2.4} />}
              </button>
            </section>
          )}

          {/* Lista selecionável de Edições */}
          <div role="radiogroup" aria-label="Edições disponíveis" className="space-y-3">
            {visibleEditions.map((edition) => {
              const isSelected = selectedEdition?.editionId === edition.editionId;
              const primaryLine = formatEditionPrimaryLine(edition);
              const secondaryParts = formatEditionSecondaryParts(edition);

              return (
                <div
                  key={edition.editionId}
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={0}
                  onClick={() => setSelected(edition.editionId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(edition.editionId);
                    }
                  }}
                  className={[
                    'soft-card rounded-[20px] p-3.5 sm:p-4 flex items-start gap-3.5 sm:gap-4 transition-all cursor-pointer',
                    isSelected
                      ? 'border-[var(--accent)] ring-2 ring-[var(--accent-ring)] bg-gradient-to-br from-[var(--surface)] to-[var(--accent-tint)]/45'
                      : 'hover:border-[var(--accent)]/30 hover:bg-[var(--surface)]',
                  ].join(' ')}
                >
                  <div className="w-[54px] sm:w-[62px] shrink-0">
                    <BookCover
                      title={edition.title}
                      authors={work.authors}
                      coverUrl={edition.coverUrl}
                      coverSource={edition.coverUrl ? 'external' : 'typographic'}
                      compact
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    {(edition.matchesIsbn || edition.isRecommended) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <EditionBadge edition={edition} />
                      </div>
                    )}

                    <h3 className="font-display text-[15px] font-bold leading-snug text-[var(--ink)] break-words">
                      {edition.title}
                    </h3>

                    {primaryLine && (
                      <p className="text-[13px] text-[var(--ink-2)] tabular-nums">{primaryLine}</p>
                    )}

                    {secondaryParts.length > 0 && (
                      <p className="text-[12px] text-[var(--muted)] tabular-nums">
                        {secondaryParts.join(' · ')}
                      </p>
                    )}

                    <div className="pt-1.5 sm:hidden">
                      <span
                        className={[
                          'w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl text-[13px] font-semibold transition-colors',
                          isSelected
                            ? 'bg-[var(--accent)] text-[var(--surface)]'
                            : 'bg-[var(--soft)] text-[var(--accent-dark)]',
                        ].join(' ')}
                      >
                        {isSelected && (
                          <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.6} />
                        )}
                        <span>{isSelected ? 'Escolhida' : 'Escolher'}</span>
                      </span>
                    </div>
                  </div>

                  <div className="hidden sm:flex items-center self-center shrink-0">
                    <span
                      className={[
                        'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold transition-colors',
                        isSelected
                          ? 'bg-[var(--accent)] text-[var(--surface)]'
                          : 'bg-[var(--soft)] text-[var(--accent-dark)]',
                      ].join(' ')}
                    >
                      {isSelected && (
                        <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.6} />
                      )}
                      <span>{isSelected ? 'Escolhida' : 'Escolher'}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {footer}
    </div>
  );
}
