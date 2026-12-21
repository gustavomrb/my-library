import { ArrowUpDown, LayoutGrid, List } from 'lucide-react';
import {
  LIBRARY_SORT_OPTIONS,
  type LibrarySortKey,
  type LibraryViewMode,
} from '@shared/library-query';

interface LibraryViewControlsProps {
  sort: LibrarySortKey;
  onSortChange: (next: LibrarySortKey) => void;
  viewMode: LibraryViewMode;
  onViewModeChange: (next: LibraryViewMode) => void;
}

export function LibraryViewControls({
  sort,
  onSortChange,
  viewMode,
  onViewModeChange,
}: LibraryViewControlsProps) {
  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="relative flex items-center">
        <ArrowUpDown
          className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 pointer-events-none"
          strokeWidth={2}
        />
        <select
          aria-label="Ordenar Livros"
          value={sort}
          onChange={(event) => onSortChange(event.target.value as LibrarySortKey)}
          className="h-11 md:h-9 pl-8 pr-7 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-[12.5px] sm:text-[13px] font-semibold text-[var(--ink-2)] outline-2 outline-transparent focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/30 cursor-pointer appearance-none shadow-[var(--shadow-sm)]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%2376646B' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'right 0.55rem center',
          }}
        >
          {LIBRARY_SORT_OPTIONS.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div
        role="group"
        aria-label="Modo de visualização"
        className="inline-flex items-center p-0.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] shadow-[var(--shadow-sm)]"
      >
        <button
          type="button"
          aria-label="Grade"
          title="Grade"
          aria-pressed={viewMode === 'grade'}
          onClick={() => onViewModeChange('grade')}
          className={[
            'h-11 min-w-[44px] md:h-8 md:min-w-0 px-3 md:px-2.5 rounded-[9px] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer',
            viewMode === 'grade'
              ? 'bg-[var(--soft)] text-[var(--accent-dark)]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]',
          ].join(' ')}
        >
          <LayoutGrid className="w-4 h-4" strokeWidth={2} />
          <span className="hidden sm:inline">Grade</span>
        </button>

        <button
          type="button"
          aria-label="Lista compacta"
          title="Lista compacta"
          aria-pressed={viewMode === 'lista'}
          onClick={() => onViewModeChange('lista')}
          className={[
            'h-11 min-w-[44px] md:h-8 md:min-w-0 px-3 md:px-2.5 rounded-[9px] inline-flex items-center justify-center gap-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer',
            viewMode === 'lista'
              ? 'bg-[var(--soft)] text-[var(--accent-dark)]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]',
          ].join(' ')}
        >
          <List className="w-4 h-4" strokeWidth={2} />
          <span className="hidden sm:inline">Lista</span>
        </button>
      </div>
    </div>
  );
}
