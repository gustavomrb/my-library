// THROWAWAY PROTOTYPE — Issue #43
// Three variants of the Edition Selector step in AddBookPage, switchable via `?variant=`, on `/adicionar`.

import {
  ArrowLeft,
  Check,
  FlaskConical,
  ScanBarcode,
  Search,
} from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BOOK_FORMAT_LABELS } from '@shared/books';
import { formatMetadataProviderLabel, type SearchLangFilter } from '@shared/metadata';
import { BookCover } from '../../components/BookCover';
import {
  ExternalRatingBadge,
  SearchLanguageToggle,
} from '../../components/ExternalBookResultCard';
import {
  PrototypeSwitcher,
  type PrototypeVariantOption,
} from '../../components/PrototypeSwitcher';
import { ScannedDuplicateAlert } from '../../components/ScannedBookFeedback';
import { StatusBanner } from '../../components/StatusBanner';
import {
  PROTOTYPE_SCENARIOS,
  computeEffectiveIsbn,
  type PrototypeEdition,
  type PrototypeScenarioId,
  type PrototypeWork,
} from './mock-data';
import { VariantA } from './VariantA';
import { VariantB } from './VariantB';
import { VariantC } from './VariantC';

const VARIANTS: readonly PrototypeVariantOption[] = [
  { key: 'A', name: 'Lista editorial' },
  { key: 'B', name: 'Destaque + grade' },
  { key: 'C', name: 'Seleção + painel fixo' },
] as const;

type PrototypeStep = 'search' | 'editions' | 'confirm';

const SCENARIO_LIST: PrototypeScenarioId[] = [
  'text',
  'isbn',
  'scanner_dup',
  'sparse_fallback',
];

export function EditionSelectorPrototype() {
  const [searchParams] = useSearchParams();
  const rawVariant = (searchParams.get('variant') ?? 'A').toUpperCase();
  const variant = VARIANTS.some((v) => v.key === rawVariant) ? rawVariant : 'A';

  const [scenarioId, setScenarioId] = useState<PrototypeScenarioId>('isbn');
  const scenario = PROTOTYPE_SCENARIOS[scenarioId];

  const [step, setStep] = useState<PrototypeStep>('editions');
  const [activeWork, setActiveWork] = useState<PrototypeWork>(scenario.work);
  const [searchQuery, setSearchQuery] = useState<string>(scenario.initialQuery);
  const [lang, setLang] = useState<SearchLangFilter>(scenario.initialLang);
  const [preserveSourceIsbn, setPreserveSourceIsbn] = useState<boolean>(true);
  const [selectedEdition, setSelectedEdition] = useState<PrototypeEdition | null>(null);
  const [lastActionNote, setLastActionNote] = useState<string>(
    'Aberto diretamente na etapa Escolher Edição para comparação visual.',
  );

  function switchScenario(nextId: PrototypeScenarioId) {
    const next = PROTOTYPE_SCENARIOS[nextId];
    setScenarioId(nextId);
    setActiveWork(next.work);
    setSearchQuery(next.initialQuery);
    setLang(next.initialLang);
    setPreserveSourceIsbn(true);
    setSelectedEdition(null);
    setStep('editions');
    setLastActionNote(`Cenário trocado para "${next.label}".`);
  }

  const ptEditions = activeWork.editions.filter((e) => e.isPortuguese);
  const autoFallbackToAll = lang === 'pt' && ptEditions.length === 0;
  const effectiveLang: SearchLangFilter = autoFallbackToAll ? 'all' : lang;
  const visibleEditions =
    effectiveLang === 'pt' ? ptEditions : activeWork.editions;

  function handleSelectEdition(edition: PrototypeEdition) {
    setSelectedEdition(edition);
    setStep('confirm');
    setLastActionNote(`Edição selecionada: "${edition.title}" (${edition.publisher ?? 'sem editora'}).`);
  }

  function handleBackToSearch() {
    setStep('search');
    setLastActionNote('Voltou para Busca preservando consulta, filtro de idioma e lista de Obras.');
  }

  function handleSearchByTitleAuthor() {
    const prefill = `${activeWork.title} ${activeWork.authors[0] ?? ''}`.trim();
    setSearchQuery(prefill);
    setStep('search');
    setLastActionNote(
      `Atalho "Buscar esta Obra por título e Autor" acionado (consulta: "${prefill}"). Preservação de ISBN mantida: ${preserveSourceIsbn ? 'sim' : 'não'}.`,
    );
  }

  function handlePickWorkFromSearch(work: PrototypeWork) {
    setActiveWork(work);
    setStep('editions');
    setLastActionNote(`Obra "${work.title}" aberta em Escolher Edição.`);
  }

  function handleScanAnother() {
    setLastActionNote('Ação stub: "Escanear outro código" reabriria a câmera do scanner.');
  }

  const effectiveIsbnInfo = selectedEdition
    ? computeEffectiveIsbn(selectedEdition, scenario.sourceIsbn, preserveSourceIsbn)
    : { isbn: null, preserved: false };

  return (
    <div className="space-y-5 pb-20">
      {/* Barra de cenário do protótipo (claramente marcada como throwaway) */}
      <div className="rounded-2xl bg-[var(--ink)] text-[var(--surface)] p-3 sm:px-4 sm:py-3 space-y-2.5 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-[12px] font-semibold">
            <FlaskConical aria-hidden="true" className="w-4 h-4 text-[var(--badge-star-fg)]" />
            <span>Protótipo UI (#43) · Cenário de teste:</span>
          </div>
          <span className="text-[11px] text-[var(--surface)]/75 tabular-nums">
            Etapa atual: <strong>{step}</strong> · Variante: <strong>{variant}</strong>
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SCENARIO_LIST.map((id) => {
            const item = PROTOTYPE_SCENARIOS[id];
            const active = id === scenarioId;
            return (
              <button
                key={id}
                type="button"
                onClick={() => switchScenario(id)}
                className={[
                  'px-3 py-1.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--accent)] text-[var(--surface)]'
                    : 'bg-white/10 text-[var(--surface)]/85 hover:bg-white/20',
                ].join(' ')}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Etapa 1 (mock): Busca */}
      {step === 'search' && (
        <div className="space-y-5 max-w-[760px]">
          <header className="space-y-1">
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
              Adicionar Livro
            </h1>
            <p className="text-[14px] text-[var(--muted)]">
              Etapa simulada de Busca — clique em uma Obra para voltar à etapa de Escolher Edição.
            </p>
          </header>

          {scenario.sourceIsbn && preserveSourceIsbn && (
            <StatusBanner
              tone="info"
              message={`ISBN informado (${scenario.sourceIsbn}) continuará preservado quando você escolher uma Edição.`}
            />
          )}

          <section className="soft-card rounded-[22px] p-4 sm:p-5 space-y-3">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="soft-input !pl-10"
                  aria-label="Consulta simulada"
                />
              </div>
              <button
                type="button"
                onClick={() => setLastActionNote(`Busca simulada executada para "${searchQuery}".`)}
                className="soft-btn-primary px-4 py-2 text-[13px] cursor-pointer shrink-0"
              >
                Buscar
              </button>
            </div>
            <SearchLanguageToggle
              value={effectiveLang}
              onChange={setLang}
              ariaLabel="Idioma da busca"
              compact
            />
          </section>

          <ul className="space-y-3">
            {scenario.searchResults.map((workItem) => (
              <li key={workItem.id}>
                <div className="soft-card rounded-[20px] p-4 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-[50px] shrink-0">
                      <BookCover
                        title={workItem.title}
                        authors={workItem.authors}
                        coverUrl={workItem.editions[0]?.coverUrl ?? null}
                        coverSource={workItem.editions[0]?.coverUrl ? 'external' : 'typographic'}
                        compact
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h2 className="font-display text-[15px] font-bold text-[var(--ink)]">
                        {workItem.title}
                      </h2>
                      <p className="text-[13px] text-[var(--muted)]">
                        {workItem.authors.join(', ')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {workItem.externalRating !== null && (
                          <ExternalRatingBadge
                            rating={workItem.externalRating}
                            count={workItem.externalRatingsCount}
                            source={workItem.provider}
                            showSource
                          />
                        )}
                        <span className="text-[12px] text-[var(--muted)]">
                          {workItem.editionsCountLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePickWorkFromSearch(workItem)}
                    className="soft-btn-primary px-4 py-2 text-[13px] shrink-0 cursor-pointer"
                  >
                    Ver Edições
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Etapa 2 (alvo do protótipo): Escolher Edição */}
      {step === 'editions' && (
        <>
          {autoFallbackToAll && (
            <div className="max-w-[760px]">
              <StatusBanner
                tone="info"
                message="Nenhuma Edição em português encontrada para esta Obra. Exibindo Todos os idiomas."
              />
            </div>
          )}

          {variant === 'A' && (
            <VariantA
              scenario={scenario}
              work={activeWork}
              visibleEditions={visibleEditions}
              lang={effectiveLang}
              onChangeLang={setLang}
              preserveSourceIsbn={preserveSourceIsbn}
              onTogglePreserveSourceIsbn={setPreserveSourceIsbn}
              onSelectEdition={handleSelectEdition}
              onBackToSearch={handleBackToSearch}
              onSearchByTitleAuthor={handleSearchByTitleAuthor}
              onScanAnother={handleScanAnother}
            />
          )}

          {variant === 'B' && (
            <VariantB
              scenario={scenario}
              work={activeWork}
              visibleEditions={visibleEditions}
              lang={effectiveLang}
              onChangeLang={setLang}
              preserveSourceIsbn={preserveSourceIsbn}
              onTogglePreserveSourceIsbn={setPreserveSourceIsbn}
              onSelectEdition={handleSelectEdition}
              onBackToSearch={handleBackToSearch}
              onSearchByTitleAuthor={handleSearchByTitleAuthor}
              onScanAnother={handleScanAnother}
            />
          )}

          {variant === 'C' && (
            <VariantC
              scenario={scenario}
              work={activeWork}
              visibleEditions={visibleEditions}
              lang={effectiveLang}
              onChangeLang={setLang}
              preserveSourceIsbn={preserveSourceIsbn}
              onTogglePreserveSourceIsbn={setPreserveSourceIsbn}
              onSelectEdition={handleSelectEdition}
              onBackToSearch={handleBackToSearch}
              onSearchByTitleAuthor={handleSearchByTitleAuthor}
              onScanAnother={handleScanAnother}
            />
          )}
        </>
      )}

      {/* Etapa 3 (mock): Confirmar Livro */}
      {step === 'confirm' && selectedEdition && (
        <div className="space-y-5 max-w-[760px]">
          <header className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setStep('editions');
                setLastActionNote(
                  'Voltou para Edições preservando Obra, filtro de idioma e toggle de ISBN.',
                );
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors cursor-pointer"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4" />
              <span>Voltar para Edições</span>
            </button>
            <h1 className="font-display text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
              Confirmar Livro
            </h1>
            <p className="text-[14px] text-[var(--muted)]">
              Prévia simulada dos campos preenchidos a partir da Edição escolhida (sem persistência).
            </p>
          </header>

          {scenario.duplicateBook && <ScannedDuplicateAlert book={scenario.duplicateBook} />}

          <div className="soft-card rounded-[22px] p-5 sm:p-6 space-y-5">
            <div className="flex items-start gap-4 pb-4 border-b border-[var(--border)]">
              <div className="w-[70px] shrink-0">
                <BookCover
                  title={selectedEdition.title}
                  authors={activeWork.authors}
                  coverUrl={selectedEdition.coverUrl}
                  coverSource={selectedEdition.coverUrl ? 'external' : 'typographic'}
                  compact
                />
              </div>
              <div className="space-y-1 min-w-0">
                <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
                  {selectedEdition.title}
                </h2>
                <p className="text-[14px] text-[var(--muted)]">{activeWork.authors.join(', ')}</p>
                {activeWork.externalRating !== null && (
                  <ExternalRatingBadge
                    rating={activeWork.externalRating}
                    count={activeWork.externalRatingsCount}
                    source={activeWork.provider}
                    showSource
                    prefix="Média externa"
                  />
                )}
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-xl bg-[var(--bg)] p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  ISBN efetivo
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5 tabular-nums">
                  {effectiveIsbnInfo.isbn ?? 'Não informado'}
                  {effectiveIsbnInfo.preserved && (
                    <span className="ml-1.5 text-[11px] font-semibold text-[var(--accent-dark)]">
                      (preservado do informado)
                    </span>
                  )}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg)] p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Formato pré-selecionado
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {scenario.entryMode === 'scanner'
                    ? 'Físico (padrão do scanner) · No acervo'
                    : selectedEdition.readingFormat
                      ? BOOK_FORMAT_LABELS[selectedEdition.readingFormat]
                      : 'Nenhum'}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg)] p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Idioma salvo no Livro
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5">
                  {selectedEdition.savedLanguage}{' '}
                  <span className="text-[12px] font-normal text-[var(--muted)]">
                    (exibido como {selectedEdition.displayLanguage})
                  </span>
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--bg)] p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Editora / Ano / Páginas
                </dt>
                <dd className="font-semibold text-[var(--ink)] mt-0.5 tabular-nums">
                  {[
                    selectedEdition.publisher,
                    selectedEdition.publishedYear,
                    selectedEdition.totalPages !== null
                      ? `${selectedEdition.totalPages} p.`
                      : selectedEdition.audioDurationLabel,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setStep('editions')}
                className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
              >
                Voltar para Edições
              </button>

              {scenario.entryMode === 'scanner' && (
                <button
                  type="button"
                  onClick={() =>
                    setLastActionNote('Ação stub: "Salvar e escanear próximo" (sem persistência).')
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] cursor-pointer"
                >
                  <ScanBarcode aria-hidden="true" className="w-4 h-4" />
                  <span>Salvar e escanear próximo</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setLastActionNote(
                    `Ação stub: "Salvar Livro" com ISBN ${effectiveIsbnInfo.isbn ?? 'vazio'} e idioma "${selectedEdition.savedLanguage}".`,
                  )
                }
                className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-5 py-2 text-[14px] cursor-pointer"
              >
                <Check aria-hidden="true" className="w-4 h-4" strokeWidth={2.5} />
                <span>Salvar Livro (stub)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Estado exposto do protótipo (regra 5: Surface the state) */}
      <aside
        aria-label="Estado atual do protótipo"
        className="max-w-[960px] rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/75 px-4 py-3 text-[12px] text-[var(--muted)] space-y-1"
      >
        <p className="font-semibold text-[var(--ink-2)]">
          Estado do protótipo · Última ação: <span className="font-normal">{lastActionNote}</span>
        </p>
        <p className="tabular-nums">
          variant=<strong>{variant}</strong> · scenario=<strong>{scenarioId}</strong> · step=
          <strong>{step}</strong> · work=<strong>{activeWork.title}</strong> ({formatMetadataProviderLabel(activeWork.provider)}) · lang=
          <strong>{effectiveLang}</strong> · preserveSourceIsbn=
          <strong>{String(preserveSourceIsbn)}</strong> · sourceIsbn=
          <strong>{scenario.sourceIsbn ?? 'null'}</strong> · selectedEdition=
          <strong>{selectedEdition?.id ?? 'null'}</strong>
        </p>
      </aside>

      <PrototypeSwitcher variants={VARIANTS} current={variant} />
    </div>
  );
}
