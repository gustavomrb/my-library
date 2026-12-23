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
import { BOOK_FORMAT_LABELS } from '@shared/books';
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

function CompactBadge({ badge }: { badge: EditionBadgeKind }) {
  if (badge === 'isbn_match') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--acervo-bg)] text-[var(--acervo-fg)]">
        <Barcode aria-hidden="true" className="w-3 h-3" />
        <span>Corresponde ao ISBN</span>
      </span>
    );
  }
  if (badge === 'recommended') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)]">
        <Sparkles aria-hidden="true" className="w-3 h-3" />
        <span>Recomendada</span>
      </span>
    );
  }
  return null;
}

/**
 * Variant C — Seleção Compacta + Painel Fixo (Master-Detail).
 * - High-density radio-selectable rows (click selects, does not immediately navigate).
 * - Sticky side preview panel on desktop (and compact bottom summary card on mobile)
 *   showing live resulting metadata + ISBN preservation toggle right next to the live ISBN
 *   + single primary CTA "Continuar com esta Edição".
 */
export function VariantC({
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
  const providerLabel = formatMetadataProviderLabel(work.provider);

  const effectiveIsbnInfo = selectedEdition
    ? computeEffectiveIsbn(selectedEdition, scenario.sourceIsbn, preserveSourceIsbn)
    : { isbn: null, preserved: false };

  const effectiveFormatLabel =
    scenario.entryMode === 'scanner'
      ? 'Físico (padrão do scanner)'
      : selectedEdition?.readingFormat
        ? BOOK_FORMAT_LABELS[selectedEdition.readingFormat]
        : 'Não definido';

  return (
    <div className="space-y-5 max-w-[1000px]">
      {/* Topo enxuto */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToSearch}
          className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
        >
          <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          <span>Voltar para busca</span>
        </button>

        <SearchLanguageToggle
          value={lang}
          onChange={onChangeLang}
          ariaLabel="Filtrar Edições por idioma"
          compact
        />
      </header>

      {scenario.duplicateBook && <ScannedDuplicateAlert book={scenario.duplicateBook} />}

      {/* Layout Mestre-Detalhe */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_328px] gap-5 items-start">
        {/* Coluna esquerda: cabeçalho compacto + lista densa radio-selecionável */}
        <div className="space-y-4 min-w-0">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[24px] font-bold tracking-[-0.03em] text-[var(--ink)] leading-tight">
                {work.title}
              </h1>
              {work.externalRating !== null ? (
                <ExternalRatingBadge
                  rating={work.externalRating}
                  count={work.externalRatingsCount}
                  source={work.provider}
                  showSource
                />
              ) : (
                providerLabel && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)]">
                    {providerLabel}
                  </span>
                )
              )}
            </div>
            <p className="text-[13px] text-[var(--muted)]">
              {work.authors.join(', ')} · Selecione uma Edição para revisar no painel
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Lista de Edições"
            className="soft-card rounded-[20px] divide-y divide-[var(--border)] overflow-hidden"
          >
            {visibleEditions.map((edition) => {
              const isSelected = selectedEdition?.id === edition.id;
              const secondaryParts = formatEditionSecondaryParts(edition);

              return (
                <button
                  key={edition.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelectedId(edition.id)}
                  className={[
                    'w-full text-left px-3.5 py-3 flex items-center gap-3 transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-[var(--accent-tint)]/75'
                      : 'bg-[var(--surface)] hover:bg-[var(--bg)]/80',
                  ].join(' ')}
                >
                  {/* Indicador radio */}
                  <span
                    aria-hidden="true"
                    className={[
                      'w-5 h-5 rounded-full grid place-items-center shrink-0 border transition-colors',
                      isSelected
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--surface)]'
                        : 'border-[var(--border-strong)] bg-[var(--surface)]',
                    ].join(' ')}
                  >
                    {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                  </span>

                  {/* Miniatura compacta */}
                  <div className="w-[40px] shrink-0">
                    <BookCover
                      title={edition.title}
                      authors={work.authors}
                      coverUrl={edition.coverUrl}
                      coverSource={edition.coverUrl ? 'external' : 'typographic'}
                      compact
                    />
                  </div>

                  {/* Metadados densos */}
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-[14px] font-bold text-[var(--ink)] truncate">
                        {edition.title}
                      </span>
                      <CompactBadge badge={edition.badge} />
                    </div>
                    <p className="text-[12px] text-[var(--ink-2)] truncate tabular-nums">
                      {formatEditionPrimaryLine(edition)}
                    </p>
                    {secondaryParts.length > 0 && (
                      <p className="text-[11.5px] text-[var(--muted)] truncate tabular-nums">
                        {secondaryParts.join(' · ')}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Atalho discreto abaixo da lista */}
          {scenario.sourceIsbn && (
            <div
              className={[
                'rounded-[16px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]',
                scenario.highlightSearchByTitleAuthor
                  ? 'bg-[var(--star-bg)] border border-[var(--star)]/30 text-[var(--ink-2)]'
                  : 'text-[var(--muted)]',
              ].join(' ')}
            >
              <span>
                {scenario.highlightSearchByTitleAuthor
                  ? 'Poucos dados para este ISBN?'
                  : 'Procurando outra tradução ou editora?'}
              </span>
              <button
                type="button"
                onClick={onSearchByTitleAuthor}
                className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 font-semibold text-[var(--accent-dark)] hover:underline cursor-pointer"
              >
                <Search aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Buscar esta Obra por título e Autor</span>
              </button>
            </div>
          )}
        </div>

        {/* Coluna direita: painel fixo de prévia e confirmação */}
        {selectedEdition && (
          <aside
            aria-label="Prévia da Edição selecionada"
            className="soft-card rounded-[22px] p-4 sm:p-5 space-y-4 lg:sticky lg:top-6"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-[68px] shrink-0">
                <BookCover
                  title={selectedEdition.title}
                  authors={work.authors}
                  coverUrl={selectedEdition.coverUrl}
                  coverSource={selectedEdition.coverUrl ? 'external' : 'typographic'}
                  compact
                />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Edição selecionada
                </p>
                <h2 className="font-display text-[16px] font-bold text-[var(--ink)] leading-snug">
                  {selectedEdition.title}
                </h2>
                <CompactBadge badge={selectedEdition.badge} />
              </div>
            </div>

            {/* Prévia dos campos que serão levados para Confirmar Livro */}
            <dl className="space-y-2 pt-3 border-t border-[var(--border)] text-[12.5px]">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Editora / Ano</dt>
                <dd className="font-medium text-[var(--ink)] text-right tabular-nums">
                  {[selectedEdition.publisher, selectedEdition.publishedYear]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">
                  {selectedEdition.totalPages !== null ? 'Páginas' : 'Duração'}
                </dt>
                <dd className="font-medium text-[var(--ink)] text-right tabular-nums">
                  {selectedEdition.totalPages !== null
                    ? `${selectedEdition.totalPages} p.`
                    : selectedEdition.audioDurationLabel ?? '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Idioma salvo</dt>
                <dd className="font-medium text-[var(--ink)] text-right">
                  {selectedEdition.savedLanguage}
                  {selectedEdition.displayLanguage !== selectedEdition.savedLanguage && (
                    <span className="text-[11px] text-[var(--muted)] ml-1">
                      ({selectedEdition.displayLanguage})
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">Formato inicial</dt>
                <dd className="font-medium text-[var(--ink)] text-right">
                  {effectiveFormatLabel}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--muted)]">ISBN no Livro</dt>
                <dd className="font-semibold text-[var(--ink)] text-right tabular-nums">
                  {effectiveIsbnInfo.isbn ?? '—'}
                  {effectiveIsbnInfo.preserved && (
                    <span className="block text-[11px] font-medium text-[var(--accent-dark)]">
                      Preservado do informado
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            {/* Toggle de preservação de ISBN ao lado da prévia ao vivo */}
            {scenario.sourceIsbn && (
              <label className="flex items-start gap-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveSourceIsbn}
                  onChange={(e) => onTogglePreserveSourceIsbn(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--accent)] rounded shrink-0 cursor-pointer"
                />
                <span className="text-[12px] leading-snug text-[var(--ink-2)]">
                  <strong className="font-semibold text-[var(--ink)] block">
                    Manter o ISBN informado
                  </strong>
                  <span className="tabular-nums text-[var(--muted)]">{scenario.sourceIsbn}</span>
                </span>
              </label>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => onSelectEdition(selectedEdition)}
                className="soft-btn-primary w-full inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[14px] shadow-[var(--shadow-accent)] cursor-pointer"
              >
                <span>Continuar com esta Edição</span>
                <ArrowRight aria-hidden="true" className="w-4 h-4" />
              </button>

              {scenario.entryMode === 'scanner' && (
                <button
                  type="button"
                  onClick={onScanAnother}
                  className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] transition-colors cursor-pointer"
                >
                  <ScanBarcode aria-hidden="true" className="w-4 h-4" />
                  <span>Escanear outro código</span>
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
