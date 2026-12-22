import { ArrowUpRight, Check, Layers, Plus } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import type { Shelf } from '@shared/shelves';

interface ShelfSelectorProps {
  shelves: Shelf[];
  selectedIds: string[];
  busy?: boolean;
  onToggle: (shelfId: string) => void;
  onCreateShelf?: (name: string) => Promise<{ ok: boolean; error?: string }>;
  showOpenLinks?: boolean;
  idPrefix?: string;
}

export function ShelfSelector({
  shelves,
  selectedIds,
  busy = false,
  onToggle,
  onCreateShelf,
  showOpenLinks = false,
  idPrefix = 'shelves',
}: ShelfSelectorProps) {
  const [newShelfName, setNewShelfName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const selectedSet = new Set(selectedIds);
  const linkedShelves = shelves.filter((shelf) => selectedSet.has(shelf.id));

  async function handleCreate() {
    if (!onCreateShelf || creating || busy) return;
    const trimmed = newShelfName.trim();
    if (!trimmed) {
      setCreateError('Informe o nome da Prateleira.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    const result = await onCreateShelf(trimmed);
    setCreating(false);
    if (!result.ok) {
      setCreateError(result.error ?? 'Não foi possível criar a Prateleira.');
      return;
    }
    setNewShelfName('');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleCreate();
    }
  }

  return (
    <div className="space-y-3">
      {shelves.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">
          Nenhuma Prateleira criada ainda. Crie uma abaixo ou no recorte{' '}
          <Link
            to="/biblioteca?secao=prateleiras"
            className="font-semibold text-[var(--accent-dark)] hover:underline"
          >
            Prateleiras
          </Link>
          .
        </p>
      ) : (
        <div
          role="group"
          aria-label="Selecionar Prateleiras"
          className="flex flex-wrap gap-2"
        >
          {shelves.map((shelf) => {
            const selected = selectedSet.has(shelf.id);
            return (
              <button
                key={shelf.id}
                type="button"
                aria-pressed={selected}
                disabled={busy || creating}
                onClick={() => onToggle(shelf.id)}
                className={[
                  'inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-3.5 md:px-3 py-2 md:py-1.5 rounded-full text-[13px] border transition-colors cursor-pointer disabled:opacity-60',
                  selected
                    ? 'bg-[var(--soft)] text-[var(--accent-dark)] border-[var(--accent)]/30 font-semibold'
                    : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] font-medium hover:bg-[var(--bg)] hover:text-[var(--ink)]',
                ].join(' ')}
              >
                {selected ? (
                  <Check aria-hidden="true" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
                ) : (
                  <Layers aria-hidden="true" className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={2} />
                )}
                <span>{shelf.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {showOpenLinks && linkedShelves.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
          <span className="text-[var(--muted)] font-medium">Abrir:</span>
          {linkedShelves.map((shelf) => (
            <Link
              key={shelf.id}
              to={`/biblioteca/prateleiras/${shelf.id}`}
              className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-3 md:px-2.5 py-2 md:py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] font-semibold text-[var(--accent-dark)] hover:bg-[var(--soft)] transition-colors"
            >
              <span>{shelf.name}</span>
              <ArrowUpRight aria-hidden="true" className="w-3.5 h-3.5" />
            </Link>
          ))}
        </div>
      )}

      {onCreateShelf && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center gap-2 max-w-md">
            <input
              id={`${idPrefix}-new-shelf`}
              type="text"
              aria-label="Nova Prateleira"
              maxLength={80}
              disabled={busy || creating}
              value={newShelfName}
              onChange={(e) => {
                setNewShelfName(e.target.value);
                if (createError) setCreateError(null);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Criar nova Prateleira..."
              className="soft-input !py-2 text-[14px]"
            />
            <button
              type="button"
              disabled={busy || creating}
              onClick={() => void handleCreate()}
              className="inline-flex items-center gap-1 min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)] hover:bg-[var(--soft-hover)] disabled:opacity-60 transition-colors shrink-0 cursor-pointer"
            >
              <Plus aria-hidden="true" className="w-3.5 h-3.5" strokeWidth={2.4} />
              <span>{creating ? 'Criando...' : 'Criar Prateleira'}</span>
            </button>
          </div>
          {createError && (
            <p role="alert" className="text-[12px] font-medium text-[var(--danger)]">
              {createError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
