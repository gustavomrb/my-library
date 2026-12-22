import { PenLine, Pencil, Plus, Quote, Trash2 } from 'lucide-react';
import {
  NOTE_TYPE_LABELS,
  formatNoteProgressRef,
  type Note,
  type NoteFilter,
} from '@shared/notes';

const NOTE_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatNoteDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return NOTE_DATE_FORMATTER.format(date);
}

interface BookNotesTabProps {
  notes: Note[];
  filter: NoteFilter;
  busy: boolean;
  onFilterChange: (next: NoteFilter) => void;
  onCreateClick: () => void;
  onEditClick: (note: Note) => void;
  onDeleteClick: (note: Note) => void;
}

export function BookNotesTab({
  notes,
  filter,
  busy,
  onFilterChange,
  onCreateClick,
  onEditClick,
  onDeleteClick,
}: BookNotesTabProps) {
  const hasPensamento = notes.some((note) => note.type === 'pensamento');
  const hasCitacao = notes.some((note) => note.type === 'citacao');
  const showTypeFilter = hasPensamento && hasCitacao;
  const effectiveFilter: NoteFilter = showTypeFilter ? filter : 'todas';

  const visibleNotes =
    effectiveFilter === 'todas'
      ? notes
      : notes.filter((note) => note.type === effectiveFilter);

  if (notes.length === 0) {
    return (
      <section
        aria-label="Anotações do Livro"
        className="soft-card rounded-[22px] p-6 sm:p-8 text-center space-y-3"
      >
        <div className="w-11 h-11 rounded-2xl bg-[var(--soft)] text-[var(--accent-dark)] grid place-items-center mx-auto">
          <PenLine aria-hidden="true" className="w-5 h-5" strokeWidth={2} />
        </div>
        <div className="space-y-1">
          <h2 className="font-display text-[19px] font-bold text-[var(--ink)]">
            Nenhuma Anotação registrada ainda
          </h2>
          <p className="text-[14px] text-[var(--muted)] max-w-[44ch] mx-auto leading-relaxed">
            Guarde Pensamentos e Citações sobre este Livro em qualquer etapa — suas Anotações
            são sempre privadas e permanecem preservadas mesmo quando você muda o Estado de
            leitura.
          </p>
        </div>
        <div className="pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCreateClick}
            className="soft-btn-primary inline-flex items-center gap-2 min-h-[44px] md:min-h-0 px-4 py-2.5 text-[13px] cursor-pointer"
          >
            <Plus aria-hidden="true" className="w-4 h-4" strokeWidth={2.4} />
            <span>Registrar primeira Anotação</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Anotações do Livro" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="font-display text-[19px] font-bold text-[var(--ink)] tabular-nums">
            {notes.length === 1 ? '1 Anotação' : `${notes.length} Anotações`}
          </h2>
          <p className="text-[12px] text-[var(--muted)]">
            Ordenadas da mais recente para a mais antiga · sempre privadas
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={onCreateClick}
          className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] cursor-pointer"
        >
          <Plus className="w-4 h-4" strokeWidth={2.4} />
          <span>Nova Anotação</span>
        </button>
      </div>

      {showTypeFilter && (
        <div
          role="group"
          aria-label="Filtrar Anotações por tipo"
          className="inline-flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              { key: 'todas', label: 'Todas' },
              { key: 'pensamento', label: 'Pensamentos' },
              { key: 'citacao', label: 'Citações' },
            ] as const
          ).map((option) => {
            const active = effectiveFilter === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(option.key)}
                className={[
                  'min-h-[44px] md:min-h-0 px-3.5 py-2 md:py-1.5 rounded-full text-[13px] font-semibold border transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30'
                    : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--border)] hover:bg-[var(--soft)]/60 hover:text-[var(--accent-dark)]',
                ].join(' ')}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      <ul aria-label="Lista de Anotações" className="space-y-3">
        {visibleNotes.map((note) => {
          const isQuote = note.type === 'citacao';
          const progressRef = formatNoteProgressRef(note);
          const TypeIcon = isQuote ? Quote : PenLine;

          return (
            <li key={note.id}>
              <article className="soft-card rounded-[20px] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={[
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold',
                        isQuote
                          ? 'bg-[var(--accent-tint)] text-[var(--accent-dark)]'
                          : 'bg-[var(--soft)] text-[var(--ink-2)]',
                      ].join(' ')}
                    >
                      <TypeIcon className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                      <span>{NOTE_TYPE_LABELS[note.type]}</span>
                    </span>

                    {progressRef && (
                      <span className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--bg)] text-[var(--ink-2)] border border-[var(--border)] tabular-nums">
                        {progressRef}
                      </span>
                    )}

                    <time
                      dateTime={note.createdAt}
                      className="text-[12px] text-[var(--muted)]"
                    >
                      {formatNoteDate(note.createdAt)}
                    </time>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Editar Anotação"
                      onClick={() => onEditClick(note)}
                      className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-3 md:px-2.5 py-2 md:py-1.5 rounded-lg text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] hover:bg-[var(--soft)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Pencil aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2} />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Excluir Anotação"
                      onClick={() => onDeleteClick(note)}
                      className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-3 md:px-2.5 py-2 md:py-1.5 rounded-lg text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--accent-tint)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Trash2 aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2} />
                      <span>Excluir</span>
                    </button>
                  </div>
                </div>

                {isQuote ? (
                  <blockquote className="border-l-[3px] border-[var(--accent)]/45 pl-3.5 text-[14px] italic text-[var(--ink)] leading-relaxed whitespace-pre-line break-words">
                    {note.content}
                  </blockquote>
                ) : (
                  <p className="text-[14px] text-[var(--ink-2)] leading-relaxed whitespace-pre-line break-words">
                    {note.content}
                  </p>
                )}
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
