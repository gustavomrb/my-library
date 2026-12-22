import { ArrowUpDown, ChevronDown, LayoutGrid, List } from 'lucide-react';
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
          aria-hidden="true"
          className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 pointer-events-none"
          strokeWidth={2}
        />
        <select
          aria-label="Ordenar Livros"
          value={sort}
          onChange={(event) => onSortChange(event.target.value as LibrarySortKey)}
          className="h-11 md:h-9 pl-8 pr-8 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--bg)] text-[13px] font-semibold text-[var(--ink-2)] outline-2 outline-transparent focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/30 transition-colors cursor-pointer appearance-none shadow-[var(--shadow-sm)]"
        >
          {LIBRARY_SORT_OPTIONS.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="w-3.5 h-3.5 text-[var(--muted)] absolute right-2.5 pointer-events-none"
          strokeWidth={2.2}
        />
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
            'h-11 min-w-[44px] md:h-8 md:min-w-0 px-3 md:px-2.5 rounded-[9px] inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer',
            viewMode === 'grade'
              ? 'bg-[var(--soft)] text-[var(--accent-dark)]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]',
          ].join(' ')}
        >
          <LayoutGrid aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
          <span className="hidden sm:inline">Grade</span>
        </button>

        <button
          type="button"
          aria-label="Lista compacta"
          title="Lista compacta"
          aria-pressed={viewMode === 'lista'}
          onClick={() => onViewModeChange('lista')}
          className={[
            'h-11 min-w-[44px] md:h-8 md:min-w-0 px-3 md:px-2.5 rounded-[9px] inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold transition-colors cursor-pointer',
            viewMode === 'lista'
              ? 'bg-[var(--soft)] text-[var(--accent-dark)]'
              : 'text-[var(--muted)] hover:text-[var(--ink)]',
          ].join(' ')}
        >
          <List aria-hidden="true" className="w-4 h-4" strokeWidth={2} />
          <span className="hidden sm:inline">Lista</span>
        </button>
      </div>
    </div>
  );
}
