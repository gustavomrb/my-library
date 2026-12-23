import {
  ArrowLeft,
  Barcode,
  Check,
  ChevronRight,
  ScanBarcode,
  Search,
  Sparkles,
} from 'lucide-react';
import { formatMetadataProviderLabel } from '@shared/metadata';
import { BookCover } from '../../components/BookCover';
import {
  ExternalRatingBadge,
  SearchLanguageToggle,
} from '../../components/ExternalBookResultCard';
import { ScannedDuplicateAlert } from '../../components/ScannedBookFeedback';
import {
  formatEditionPrimaryLine,
  formatEditionSecondaryParts,
  type EditionBadgeKind,
  type VariantSharedProps,
} from './mock-data';

function HeroBadge({ badge }: { badge: EditionBadgeKind }) {
  if (badge === 'isbn_match') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold bg-[var(--acervo-bg)] text-[var(--acervo-fg)] border border-[var(--border-success)]">
        <Barcode aria-hidden="true" className="w-3.5 h-3.5" />
        <span>Corresponde ao ISBN</span>
      </span>
    );
  }
  if (badge === 'recommended') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] border border-[var(--accent)]/25">
        <Sparkles aria-hidden="true" className="w-3.5 h-3.5" />
        <span>Edição recomendada</span>
      </span>
    );
  }
  return null;
}

/**
 * Variant B — Destaque + Grade Comparativa (wider container, hero spotlight + 2-column grid).
 * - Open-canvas typographic Obra header with step breadcrumb (no wrapper box).
 * - Featured Hero card for the #1 edition (larger cover, immediate primary CTA).
 * - "Outras edições" section with language toggle + ISBN preservation switch placed
 *   right where the user branches away from the matched ISBN.
 * - 2-column scannable comparison grid on desktop (compact stack on mobile).
 */
export function VariantB({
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
  const [heroEdition, ...otherEditions] = visibleEditions;
  const providerLabel = formatMetadataProviderLabel(work.provider);

  return (
    <div className="space-y-6 max-w-[960px]">
      {/* Breadcrumb de etapas + ações de topo */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Etapas de Adicionar Livro" className="flex items-center gap-1.5 text-[12px] font-semibold">
            <button
              type="button"
              onClick={onBackToSearch}
              className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
            >
              <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Busca</span>
            </button>
            <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 text-[var(--muted)]/60" />
            <span className="text-[var(--accent-dark)]">Escolher Edição</span>
            <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 text-[var(--muted)]/60" />
            <span className="text-[var(--muted)]/70">Confirmar Livro</span>
          </nav>

          {scenario.entryMode === 'scanner' && (
            <button
              type="button"
              onClick={onScanAnother}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
            >
              <ScanBarcode aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Escanear outro código</span>
            </button>
          )}
        </div>

        {/* Cabeçalho tipográfico aberto da Obra (sem card) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-2 border-b border-[var(--border)]">
          <div className="space-y-1 min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--accent-dark)]">
              Obra selecionada
            </p>
            <h1 className="font-display text-[26px] sm:text-[30px] font-bold tracking-[-0.03em] text-[var(--ink)] leading-tight">
              {work.title}
            </h1>
            <p className="text-[14px] text-[var(--muted)]">{work.authors.join(', ')}</p>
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
                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)]">
                  Fonte: {providerLabel}
                </span>
              )
            )}
          </div>
        </div>
      </header>

      {scenario.duplicateBook && <ScannedDuplicateAlert book={scenario.duplicateBook} />}

      {/* Edição principal em destaque (Hero Spotlight) */}
      {heroEdition && (
        <section aria-label="Edição em destaque">
          <div className="soft-card rounded-[24px] p-5 sm:p-6 border-[var(--accent)]/30 bg-gradient-to-r from-[var(--surface)] via-[var(--surface)] to-[var(--accent-tint)]/45">
            <div className="flex flex-col sm:flex-row items-start gap-5">
              <div className="w-[82px] sm:w-[96px] shrink-0">
                <BookCover
                  title={heroEdition.title}
                  authors={work.authors}
                  coverUrl={heroEdition.coverUrl}
                  coverSource={heroEdition.coverUrl ? 'external' : 'typographic'}
                  compact
                />
              </div>

              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <HeroBadge badge={heroEdition.badge} />
                  {heroEdition.provider && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)]">
                      {formatMetadataProviderLabel(heroEdition.provider)}
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="font-display text-[20px] font-bold text-[var(--ink)] leading-snug">
                    {heroEdition.title}
                  </h2>
                  <p className="text-[14px] text-[var(--ink-2)] mt-0.5 tabular-nums">
                    {formatEditionPrimaryLine(heroEdition)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[12px] tabular-nums">
                  {formatEditionSecondaryParts(heroEdition).map((part) => (
                    <span
                      key={part}
                      className="px-2.5 py-0.5 rounded-full bg-[var(--bg)] text-[var(--muted)] border border-[var(--border)] font-medium"
                    >
                      {part}
                    </span>
                  ))}
                </div>

                <div className="pt-1 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectEdition(heroEdition)}
                    className="soft-btn-primary inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-0 px-5 py-2.5 text-[14px] shadow-[var(--shadow-accent)] cursor-pointer w-full sm:w-auto"
                  >
                    <Check aria-hidden="true" className="w-4 h-4" strokeWidth={2.5} />
                    <span>Usar esta Edição</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Seção "Outras Edições" + filtro de idioma + preservação de ISBN */}
      <section aria-label="Outras Edições" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[17px] font-bold text-[var(--ink)]">
              {otherEditions.length > 0
                ? `Outras Edições (${otherEditions.length})`
                : 'Nenhuma outra Edição neste idioma'}
            </h2>
            {otherEditions.length === 0 && lang === 'pt' && (
              <p className="text-[12px] text-[var(--muted)]">
                Experimente alternar para Todos os idiomas ou buscar a Obra por título e Autor.
              </p>
            )}
          </div>

          <SearchLanguageToggle
            value={lang}
            onChange={onChangeLang}
            ariaLabel="Filtrar Edições por idioma"
            compact
          />
        </div>

        {/* Controle de preservação do ISBN posicionado exatamente onde se escolhe trocar de edição */}
        {scenario.sourceIsbn && (
          <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="flex items-start sm:items-center gap-3 cursor-pointer flex-1">
              <input
                type="checkbox"
                checked={preserveSourceIsbn}
                onChange={(e) => onTogglePreserveSourceIsbn(e.target.checked)}
                className="mt-0.5 sm:mt-0 w-4 h-4 accent-[var(--accent)] rounded shrink-0 cursor-pointer"
              />
              <span className="text-[13px] text-[var(--ink)]">
                <strong className="font-semibold">
                  Manter o ISBN informado (<span className="tabular-nums">{scenario.sourceIsbn}</span>)
                </strong>{' '}
                <span className="text-[var(--muted)]">
                  ao trocar para outra Edição
                </span>
              </span>
            </label>
            <span className="text-[11px] font-semibold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[var(--soft)] text-[var(--accent-dark)] self-start sm:self-center shrink-0">
              {preserveSourceIsbn ? 'ISBN preservado' : 'Usará ISBN da Edição'}
            </span>
          </div>
        )}

        {otherEditions.length > 0 && (
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {otherEditions.map((edition) => {
              const secondaryParts = formatEditionSecondaryParts(edition);
              return (
                <li key={edition.id}>
                  <button
                    type="button"
                    onClick={() => onSelectEdition(edition)}
                    className="group w-full text-left soft-card rounded-[18px] p-3.5 flex items-start gap-3.5 hover:border-[var(--accent)]/40 hover:bg-[var(--accent-tint)]/25 transition-all cursor-pointer h-full"
                  >
                    <div className="w-[48px] shrink-0">
                      <BookCover
                        title={edition.title}
                        authors={work.authors}
                        coverUrl={edition.coverUrl}
                        coverSource={edition.coverUrl ? 'external' : 'typographic'}
                        compact
                      />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-[14px] font-bold text-[var(--ink)] leading-snug line-clamp-2">
                          {edition.title}
                        </h3>
                        {edition.badge === 'recommended' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] shrink-0">
                            <Sparkles aria-hidden="true" className="w-2.5 h-2.5" />
                            <span>Recomendada</span>
                          </span>
                        )}
                      </div>

                      <p className="text-[12px] text-[var(--ink-2)] tabular-nums">
                        {formatEditionPrimaryLine(edition)}
                      </p>

                      {secondaryParts.length > 0 && (
                        <p className="text-[11.5px] text-[var(--muted)] tabular-nums">
                          {secondaryParts.join(' · ')}
                        </p>
                      )}

                      <span className="inline-flex items-center gap-1 pt-1 text-[12px] font-semibold text-[var(--accent-dark)] group-hover:underline">
                        <span>Escolher esta Edição</span>
                        <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Atalho discreto ou destacado no rodapé */}
      {scenario.sourceIsbn && (
        <footer
          className={[
            'rounded-[18px] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5',
            scenario.highlightSearchByTitleAuthor
              ? 'bg-[var(--star-bg)] border border-[var(--star)]/30'
              : 'border border-dashed border-[var(--border-strong)] bg-[var(--bg)]',
          ].join(' ')}
        >
          <span className="text-[13px] text-[var(--ink-2)]">
            {scenario.highlightSearchByTitleAuthor
              ? 'Poucos dados para este ISBN? Tente localizar a Obra principal na busca.'
              : 'Quer explorar outras Edições desta Obra fora deste ISBN?'}
          </span>
          <button
            type="button"
            onClick={onSearchByTitleAuthor}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--accent-dark)] border border-[var(--border-strong)] hover:bg-[var(--soft)] transition-colors shrink-0 cursor-pointer"
          >
            <Search aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Buscar esta Obra por título e Autor</span>
          </button>
        </footer>
      )}
    </div>
  );
}
