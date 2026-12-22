import { Check, ChevronDown, Heart, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BOOK_FORMATS,
  BOOK_FORMAT_LABELS,
  OWNERSHIP_STATUSES,
  OWNERSHIP_STATUS_LABELS,
  READING_STATUSES,
  READING_STATUS_LABELS,
  type BookFormat,
  type OwnershipStatus,
  type ReadingStatus,
} from '@shared/books';
import {
  RATING_FILTER_OPTIONS,
  type LibraryFilters,
  type RatingFilterOption,
} from '@shared/library-query';
import type { Shelf } from '@shared/shelves';
import { formatBookCount } from '../lib/shelf-ui';
import { Dialog } from './Dialog';

interface FilterOption<T extends string = string> {
  value: T;
  label: string;
}

export type ArrayFilterField =
  | 'ownershipStatuses'
  | 'readingStatuses'
  | 'genres'
  | 'formats'
  | 'shelfIds'
  | 'ratingFilters';

export type ArrayFilterValue<K extends ArrayFilterField> = LibraryFilters[K][number];

export interface LibraryFiltersBarProps {
  filters: LibraryFilters;
  showOwnershipFilter: boolean;
  availableGenres: string[];
  shelves: Shelf[];
  activeFilterCount: number;
  onToggleFilter: <K extends ArrayFilterField>(field: K, value: ArrayFilterValue<K>) => void;
  onClearFilters: () => void;
}

const OWNERSHIP_OPTIONS: FilterOption<OwnershipStatus>[] = OWNERSHIP_STATUSES.map((status) => ({
  value: status,
  label: OWNERSHIP_STATUS_LABELS[status],
}));

const READING_OPTIONS: FilterOption<ReadingStatus>[] = READING_STATUSES.map((status) => ({
  value: status,
  label: READING_STATUS_LABELS[status],
}));

const FORMAT_OPTIONS: FilterOption<BookFormat>[] = BOOK_FORMATS.map((format) => ({
  value: format,
  label: BOOK_FORMAT_LABELS[format],
}));

const RATING_OPTIONS: FilterOption<RatingFilterOption>[] = RATING_FILTER_OPTIONS.map((option) => ({
  value: option.key,
  label: option.label,
}));

function buildDynamicOptions(availableGenres: string[], shelves: Shelf[]) {
  return {
    genreOptions: availableGenres.map((genre) => ({ value: genre, label: genre })),
    shelfOptions: shelves.map((shelf) => ({ value: shelf.id, label: shelf.name })),
  };
}

interface DesktopFilterDropdownProps<T extends string> {
  label: string;
  options: FilterOption<T>[];
  selected: T[];
  emptyMessage?: string;
  onToggle: (value: T) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
}

function DesktopFilterDropdown<T extends string>({
  label,
  options,
  selected,
  emptyMessage,
  onToggle,
  isOpen,
  onToggleOpen,
  onClose,
}: DesktopFilterDropdownProps<T>) {
  const count = selected.length;
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        triggerRef.current?.focus();
      }
    }

    function handleFocusIn(event: FocusEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        onCloseRef.current();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [isOpen]);

  return (
    <div
      ref={dropdownRef}
      className="relative"
      onBlur={(event) => {
        if (!isOpen) return;
        const nextFocused = event.relatedTarget as Node | null;
        if (nextFocused && !dropdownRef.current?.contains(nextFocused)) {
          onClose();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="true"
        onClick={onToggleOpen}
        className={[
          'inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer whitespace-nowrap',
          count > 0 || isOpen
            ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
            : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border-strong)] hover:bg-[var(--bg)]',
        ].join(' ')}
      >
        <span>{label}</span>
        {count > 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[12px] leading-none tabular-nums bg-[var(--surface)]/80 text-[var(--accent-dark)]">
            {count}
          </span>
        )}
        <ChevronDown
          aria-hidden="true"
          className={['w-3.5 h-3.5 transition-transform', isOpen ? 'rotate-180' : ''].join(' ')}
          strokeWidth={2.2}
        />
      </button>

      {isOpen && (
        <div
          role="group"
          aria-label={`Filtrar por ${label}`}
          className="absolute left-0 mt-1.5 min-w-[210px] max-w-[260px] max-h-[260px] overflow-y-auto rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-[var(--shadow-popover)] p-1.5 z-40 space-y-0.5"
        >
          {options.length === 0 ? (
            <p className="px-3 py-2 text-[12px] text-[var(--muted)]">
              {emptyMessage ?? 'Nenhuma opção disponível.'}
            </p>
          ) : (
            options.map((option) => {
              const isSelected = selected.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onToggle(option.value)}
                  className={[
                    'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium text-left transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-[var(--soft)] text-[var(--accent-dark)] font-semibold'
                      : 'text-[var(--ink-2)] hover:bg-[var(--bg)]',
                  ].join(' ')}
                >
                  <span className="truncate">{option.label}</span>
                  {isSelected && <Check aria-hidden="true" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function DesktopFilterBar({
  filters,
  showOwnershipFilter,
  availableGenres,
  shelves,
  activeFilterCount,
  onToggleFilter,
  onClearFilters,
}: LibraryFiltersBarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;

    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!showOwnershipFilter && openMenu === 'posse') {
      setOpenMenu(null);
    }
  }, [showOwnershipFilter, openMenu]);

  const { genreOptions, shelfOptions } = buildDynamicOptions(availableGenres, shelves);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Barra de filtros"
      className="hidden md:flex flex-wrap items-center gap-2"
    >
      {showOwnershipFilter && (
        <DesktopFilterDropdown
          label="Situação de posse"
          options={OWNERSHIP_OPTIONS}
          selected={filters.ownershipStatuses}
          onToggle={(value) => onToggleFilter('ownershipStatuses', value)}
          isOpen={openMenu === 'posse'}
          onToggleOpen={() => setOpenMenu((prev) => (prev === 'posse' ? null : 'posse'))}
          onClose={() => setOpenMenu((prev) => (prev === 'posse' ? null : prev))}
        />
      )}

      <DesktopFilterDropdown
        label="Estado de leitura"
        options={READING_OPTIONS}
        selected={filters.readingStatuses}
        onToggle={(value) => onToggleFilter('readingStatuses', value)}
        isOpen={openMenu === 'estado'}
        onToggleOpen={() => setOpenMenu((prev) => (prev === 'estado' ? null : 'estado'))}
        onClose={() => setOpenMenu((prev) => (prev === 'estado' ? null : prev))}
      />

      <DesktopFilterDropdown
        label="Gênero"
        options={genreOptions}
        selected={filters.genres}
        emptyMessage="Nenhum Gênero cadastrado ainda."
        onToggle={(value) => onToggleFilter('genres', value)}
        isOpen={openMenu === 'genero'}
        onToggleOpen={() => setOpenMenu((prev) => (prev === 'genero' ? null : 'genero'))}
        onClose={() => setOpenMenu((prev) => (prev === 'genero' ? null : prev))}
      />

      <DesktopFilterDropdown
        label="Formato"
        options={FORMAT_OPTIONS}
        selected={filters.formats}
        onToggle={(value) => onToggleFilter('formats', value)}
        isOpen={openMenu === 'formato'}
        onToggleOpen={() => setOpenMenu((prev) => (prev === 'formato' ? null : 'formato'))}
        onClose={() => setOpenMenu((prev) => (prev === 'formato' ? null : prev))}
      />

      <DesktopFilterDropdown
        label="Prateleira"
        options={shelfOptions}
        selected={filters.shelfIds}
        emptyMessage="Nenhuma Prateleira criada ainda."
        onToggle={(value) => onToggleFilter('shelfIds', value)}
        isOpen={openMenu === 'prateleira'}
        onToggleOpen={() => setOpenMenu((prev) => (prev === 'prateleira' ? null : 'prateleira'))}
        onClose={() => setOpenMenu((prev) => (prev === 'prateleira' ? null : prev))}
      />

      <DesktopFilterDropdown
        label="Avaliação"
        options={RATING_OPTIONS}
        selected={filters.ratingFilters}
        onToggle={(value) => onToggleFilter('ratingFilters', value)}
        isOpen={openMenu === 'avaliacao'}
        onToggleOpen={() => setOpenMenu((prev) => (prev === 'avaliacao' ? null : 'avaliacao'))}
        onClose={() => setOpenMenu((prev) => (prev === 'avaliacao' ? null : prev))}
      />

      {activeFilterCount > 0 && (
        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onClearFilters();
          }}
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full text-[12px] font-semibold text-[var(--accent-dark)] hover:bg-[var(--soft)] transition-colors cursor-pointer"
        >
          <RotateCcw aria-hidden="true" className="w-3 h-3" strokeWidth={2.2} />
          <span>Limpar filtros</span>
        </button>
      )}
    </div>
  );
}

interface FilterChipGroupProps<T extends string> {
  title: string;
  options: FilterOption<T>[];
  selected: T[];
  onToggle: (value: T) => void;
}

function FilterChipGroup<T extends string>({
  title,
  options,
  selected,
  onToggle,
}: FilterChipGroupProps<T>) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-[13px] font-bold uppercase tracking-wide text-[var(--muted)]">
        {title}
      </legend>
      <div role="group" aria-label={`Filtrar por ${title}`} className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const isSelected = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggle(option.value)}
              className={[
                'inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
                isSelected
                  ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/35'
                  : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border-strong)] hover:bg-[var(--bg)]',
              ].join(' ')}
            >
              <span>{option.label}</span>
              {isSelected && <Check aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.4} />}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

interface MobileFiltersSheetProps extends LibraryFiltersBarProps {
  open: boolean;
  resultCount: number;
  onToggleFavorites: () => void;
  onClose: () => void;
}

export function MobileFiltersSheet({
  open,
  resultCount,
  onClose,
  filters,
  showOwnershipFilter,
  availableGenres,
  shelves,
  activeFilterCount,
  onToggleFilter,
  onToggleFavorites,
  onClearFilters,
}: MobileFiltersSheetProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(min-width: 768px)');
    if (mediaQuery.matches) {
      onCloseRef.current();
      return;
    }
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        onCloseRef.current();
      }
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, [open]);

  if (!open) return null;

  const { genreOptions, shelfOptions } = buildDynamicOptions(availableGenres, shelves);

  return (
    <Dialog
      open={open}
      ariaLabel="Filtros da Biblioteca"
      bottomSheet
      onClose={onClose}
      backdropClassName="md:hidden"
      dialogClassName="w-full max-h-[85vh] rounded-t-[24px] bg-[var(--surface)] border-t border-[var(--border-strong)] shadow-[var(--shadow-card)] flex flex-col overflow-hidden"
    >
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-[var(--border-strong)]" />
        </div>

        <div className="px-5 py-3 flex items-center justify-between border-b border-[var(--border)] shrink-0">
          <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
            Filtros
            {activeFilterCount > 0 && (
              <span className="ml-2 text-[12px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-[var(--soft)] text-[var(--accent-dark)]">
                {activeFilterCount}
              </span>
            )}
          </h2>

          <button
            type="button"
            aria-label="Fechar filtros"
            onClick={onClose}
            className="w-11 h-11 rounded-xl text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)] grid place-items-center cursor-pointer"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-bold uppercase tracking-wide text-[var(--muted)]">
              Favoritos
            </legend>
            <button
              type="button"
              aria-pressed={filters.favoritesOnly}
              onClick={onToggleFavorites}
              className={[
                'inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
                filters.favoritesOnly
                  ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/35'
                  : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border-strong)] hover:bg-[var(--bg)]',
              ].join(' ')}
            >
              <Heart
                aria-hidden="true"
                className={['w-3.5 h-3.5', filters.favoritesOnly ? 'fill-current' : ''].join(' ')}
                strokeWidth={2.2}
              />
              <span>Somente Favoritos</span>
            </button>
          </fieldset>

          {showOwnershipFilter && (
            <FilterChipGroup
              title="Situação de posse"
              options={OWNERSHIP_OPTIONS}
              selected={filters.ownershipStatuses}
              onToggle={(value) => onToggleFilter('ownershipStatuses', value)}
            />
          )}

          <FilterChipGroup
            title="Estado de leitura"
            options={READING_OPTIONS}
            selected={filters.readingStatuses}
            onToggle={(value) => onToggleFilter('readingStatuses', value)}
          />

          <FilterChipGroup
            title="Avaliação"
            options={RATING_OPTIONS}
            selected={filters.ratingFilters}
            onToggle={(value) => onToggleFilter('ratingFilters', value)}
          />

          <FilterChipGroup
            title="Formato"
            options={FORMAT_OPTIONS}
            selected={filters.formats}
            onToggle={(value) => onToggleFilter('formats', value)}
          />

          {genreOptions.length > 0 && (
            <FilterChipGroup
              title="Gênero"
              options={genreOptions}
              selected={filters.genres}
              onToggle={(value) => onToggleFilter('genres', value)}
            />
          )}

          {shelfOptions.length > 0 && (
            <FilterChipGroup
              title="Prateleira"
              options={shelfOptions}
              selected={filters.shelfIds}
              onToggle={(value) => onToggleFilter('shelfIds', value)}
            />
          )}
        </div>

        <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] border-t border-[var(--border)] bg-[var(--surface)] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={activeFilterCount === 0}
            onClick={onClearFilters}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl text-[13px] font-semibold text-[var(--ink-2)] bg-[var(--bg)] hover:bg-[var(--soft)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            Limpar filtros
          </button>

          <button
            type="button"
            onClick={onClose}
            className="soft-btn-primary flex-1 min-h-[44px] py-2.5 px-4 text-[14px] cursor-pointer"
          >
            Ver {formatBookCount(resultCount)}
          </button>
        </div>
    </Dialog>
  );
}
