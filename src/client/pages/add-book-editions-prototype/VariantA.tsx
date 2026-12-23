import {
  ArrowLeft,
  ArrowRight,
  Barcode,
  Check,
  ScanBarcode,
  Search,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatMetadataProviderLabel } from '@shared/metadata';
import { BookCover } from '../../components/BookCover';
import {
  ExternalRatingBadge,
  SearchLanguageToggle,
} from '../../components/ExternalBookResultCard';
import { ScannedDuplicateAlert } from '../../components/ScannedBookFeedback';
import {
  computeEffectiveIsbn,
  formatEditionPrimaryLine,
  formatEditionSecondaryParts,
  type EditionBadgeKind,
  type VariantSharedProps,
} from './mock-data';

function EditionBadge({ badge }: { badge: EditionBadgeKind }) {
  if (badge === 'isbn_match') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border border-[var(--border-success)]">
        <Barcode aria-hidden="true" className="w-3 h-3" />
        <span>Corresponde ao ISBN</span>
      </span>
    );
  }
  if (badge === 'recommended') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] border border-[var(--accent)]/25">
        <Sparkles aria-hidden="true" className="w-3 h-3" />
        <span>Recomendada</span>
      </span>
    );
  }
  return null;
}

/**
 * Variant A — Lista editorial selecionável (single-column, familiar AddBookPage rhythm).
 * - Obra summary card at top with language toggle and inline ISBN preservation strip.
 * - Vertical list of horizontal selectable edition cards:
 *   - First edition (`Corresponde ao ISBN` or `Recomendada`) selected by default.
 *   - Active card shows "Escolhida" state; inactive cards show "Escolher".
 * - Sticky bottom confirmation bar with selected edition summary + primary "Continuar" CTA.
 * - Discrete utility footer for title+author shortcut and scanner action.
 */
export function VariantA({
  scenario,
  work,
  visibleEditions,
  lang,
  onChangeLang,
  preserveSourceIsbn,
  onTogglePreserveSourceIsbn,
  onSelectEdition,
  onBackToSearch,
  onSearchByTitleAuthor,
  onScanAnother,
}: VariantSharedProps) {
  const [selectedId, setSelectedId] = useState<string>(visibleEditions[0]?.id ?? '');

  useEffect(() => {
    if (!visibleEditions.some((e) => e.id === selectedId)) {
      setSelectedId(visibleEditions[0]?.id ?? '');
    }
  }, [selectedId, visibleEditions]);

  const selectedEdition =
    visibleEditions.find((e) => e.id === selectedId) ?? visibleEditions[0] ?? null;
  const effectiveIsbnInfo = selectedEdition
    ? computeEffectiveIsbn(selectedEdition, scenario.sourceIsbn, preserveSourceIsbn)
    : { isbn: null, preserved: false };

  const providerLabel = formatMetadataProviderLabel(work.provider);

  return (
    <div className="space-y-5 max-w-[760px]">
      {/* Navegação + título da etapa */}
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToSearch}
            className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
          >
            <ArrowLeft aria-hidden="true" className="w-4 h-4" />
            <span>Voltar para busca</span>
          </button>

          {scenario.entryMode === 'scanner' && (
            <button
              type="button"
              onClick={onScanAnother}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
            >
              <ScanBarcode aria-hidden="true" className="w-4 h-4" />
              <span>Escanear outro código</span>
            </button>
          )}
        </div>

        <div>
          <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
            Escolher Edição
          </h1>
          <p className="text-[14px] text-[var(--muted)] mt-1">
            Escolha a Edição que melhor corresponde ao seu Livro para preencher os dados.
          </p>
        </div>
      </header>

      {scenario.duplicateBook && <ScannedDuplicateAlert book={scenario.duplicateBook} />}

      {/* Cabeçalho da Obra */}
      <section
        aria-label="Resumo da Obra"
        className="soft-card rounded-[22px] p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="font-display text-[19px] font-bold tracking-[-0.02em] text-[var(--ink)] leading-snug">
              {work.title}
            </h2>
            <p className="text-[14px] text-[var(--muted)]">
              {work.authors.join(', ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {work.externalRating !== null ? (
              <ExternalRatingBadge
                rating={work.externalRating}
                count={work.externalRatingsCount}
                source={work.provider}
                showSource
                size="sm"
              />
            ) : (
              providerLabel && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)]">
                  Fonte: {providerLabel}
                </span>
              )
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border)]">
          <SearchLanguageToggle
            value={lang}
            onChange={onChangeLang}
            ariaLabel="Filtrar Edições por idioma"
            compact
          />
          <span className="text-[12px] font-medium text-[var(--muted)] tabular-nums">
            {visibleEditions.length === 1
              ? '1 Edição listada'
              : `${visibleEditions.length} Edições listadas`}
          </span>
        </div>

        {/* Controle de preservação do ISBN informado */}
        {scenario.sourceIsbn && (
          <label className="flex items-start gap-3 rounded-2xl bg-[var(--accent-tint)]/70 border border-[var(--accent)]/20 px-3.5 py-3 cursor-pointer">
            <input
              type="checkbox"
              checked={preserveSourceIsbn}
              onChange={(e) => onTogglePreserveSourceIsbn(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[var(--accent)] rounded shrink-0 cursor-pointer"
            />
            <span className="space-y-0.5 text-[13px]">
              <span className="font-semibold text-[var(--ink)] block">
                Manter o ISBN informado (<span className="tabular-nums">{scenario.sourceIsbn}</span>)
              </span>
              <span className="text-[12px] text-[var(--muted)] block">
                Se você escolher outra Edição abaixo, o ISBN original continua preservado em Confirmar Livro.
              </span>
            </span>
          </label>
        )}
      </section>

      {/* Caixa da Edição escolhida acima das opções */}
      {selectedEdition && (
        <section
          aria-label="Edição escolhida"
          className="soft-card rounded-[20px] border-[var(--accent)]/35 bg-gradient-to-r from-[var(--surface)] to-[var(--accent-tint)]/45 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent-dark)]">
              Edição escolhida
            </p>
            <p className="font-display text-[15px] font-bold text-[var(--ink)] truncate">
              {selectedEdition.title}
              {selectedEdition.publisher ? ` · ${selectedEdition.publisher}` : ''}
            </p>
            <p className="text-[12px] text-[var(--muted)] tabular-nums">
              {effectiveIsbnInfo.isbn ? (
                <>
                  ISBN {effectiveIsbnInfo.isbn}
                  {effectiveIsbnInfo.preserved && (
                    <span className="ml-1.5 font-semibold text-[var(--accent-dark)]">
                      (informado preservado)
                    </span>
                  )}
                </>
              ) : (
                'Sem ISBN informado'
              )}
              {selectedEdition.bindingLabel ? ` · ${selectedEdition.bindingLabel}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onSelectEdition(selectedEdition)}
            className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[14px] shadow-[var(--shadow-accent)] shrink-0 cursor-pointer w-full sm:w-auto"
          >
            <span>Continuar</span>
            <ArrowRight aria-hidden="true" className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* Lista vertical de Edições selecionáveis */}
      <div role="radiogroup" aria-label="Edições disponíveis" className="space-y-3">
        {visibleEditions.map((edition) => {
          const isSelected = selectedEdition?.id === edition.id;
          const primaryLine = formatEditionPrimaryLine(edition);
          const secondaryParts = formatEditionSecondaryParts(edition);
          const editionProviderLabel = edition.provider
            ? formatMetadataProviderLabel(edition.provider)
            : null;

          return (
            <div
              key={edition.id}
              role="radio"
              aria-checked={isSelected}
              tabIndex={0}
              onClick={() => setSelectedId(edition.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedId(edition.id);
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
                <div className="flex flex-wrap items-center gap-2">
                  <EditionBadge badge={edition.badge} />
                  {editionProviderLabel && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)]">
                      {editionProviderLabel}
                    </span>
                  )}
                </div>

                <h3 className="font-display text-[15px] font-bold leading-snug text-[var(--ink)] break-words">
                  {edition.title}
                </h3>

                {primaryLine && (
                  <p className="text-[13px] text-[var(--ink-2)] tabular-nums">
                    {primaryLine}
                  </p>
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
                    {isSelected && <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.6} />}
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
                  {isSelected && <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.6} />}
                  <span>{isSelected ? 'Escolhida' : 'Escolher'}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Rodapé com atalho de busca por título e Autor (fluxo ISBN / scanner) */}
      {scenario.sourceIsbn && (
        <footer
          className={[
            'rounded-[20px] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3',
            scenario.highlightSearchByTitleAuthor
              ? 'bg-[var(--star-bg)] border border-[var(--star)]/30'
              : 'bg-[var(--surface)] border border-[var(--border)]',
          ].join(' ')}
        >
          <p className="text-[13px] text-[var(--ink-2)]">
            {scenario.highlightSearchByTitleAuthor
              ? 'Poucos dados para este ISBN? Busque a Obra por título e Autor para ver outras Edições.'
              : 'Não encontrou a Edição ideal neste cadastro?'}
          </p>
          <button
            type="button"
            onClick={onSearchByTitleAuthor}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors shrink-0 cursor-pointer"
          >
            <Search aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Buscar esta Obra por título e Autor</span>
          </button>
        </footer>
      )}
    </div>
  );
}
