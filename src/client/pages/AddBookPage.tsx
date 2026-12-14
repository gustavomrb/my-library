import { ArrowLeft, Check } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { OWNERSHIP_STATUSES, type OwnershipStatus } from '@shared/books';
import type { Shelf } from '@shared/shelves';
import {
  BookMetadataFields,
  createEmptyBookFormState,
  parseBookFormState,
  type BookFormState,
} from '../components/BookMetadataFields';
import { ShelfSelector } from '../components/ShelfSelector';
import { StatusBanner, type StatusBannerProps } from '../components/StatusBanner';
import { createBook, fetchBootstrap } from '../lib/books-api';
import { createShelf } from '../lib/shelves-api';

function resolveInitialOwnership(param: string | null): OwnershipStatus {
  if (param && (OWNERSHIP_STATUSES as readonly string[]).includes(param)) {
    return param as OwnershipStatus;
  }
  return 'no_acervo';
}

export function AddBookPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialOwnership = resolveInitialOwnership(searchParams.get('posse'));

  const [form, setForm] = useState<BookFormState>(() =>
    createEmptyBookFormState(initialOwnership),
  );
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [selectedShelfIds, setSelectedShelfIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<StatusBannerProps | null>(null);

  useEffect(() => {
    let active = true;
    async function loadShelves() {
      const result = await fetchBootstrap();
      if (!active || !result.ok) return;
      setShelves(result.data.shelves);
    }
    void loadShelves();
    return () => {
      active = false;
    };
  }, []);

  function handleToggleShelf(shelfId: string) {
    setSelectedShelfIds((prev) =>
      prev.includes(shelfId) ? prev.filter((id) => id !== shelfId) : [...prev, shelfId],
    );
  }

  async function handleCreateInlineShelf(name: string) {
    const result = await createShelf({ name });
    if (!result.ok) {
      return { ok: false, error: result.message };
    }
    setShelves((prev) =>
      [...prev, result.data].sort((a, b) =>
        a.normalizedName.localeCompare(b.normalizedName),
      ),
    );
    setSelectedShelfIds((prev) =>
      prev.includes(result.data.id) ? prev : [...prev, result.data.id],
    );
    return { ok: true };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const parsed = parseBookFormState(form);
    if (!parsed.ok) {
      setFeedback({ tone: 'error', message: parsed.message });
      return;
    }

    setSaving(true);
    const result = await createBook({
      ...parsed.data,
      shelfIds: selectedShelfIds,
      coverSource: 'typographic',
    });
    setSaving(false);

    if (!result.ok) {
      setFeedback({ tone: 'error', message: result.message });
      return;
    }

    navigate(`/livros/${result.data.id}`, {
      replace: true,
      state: { statusMessage: 'Livro adicionado à Biblioteca.' },
    });
  }

  return (
    <div className="space-y-6 max-w-[760px]">
      <header className="space-y-2">
        <Link
          to="/biblioteca"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--accent-dark)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Biblioteca</span>
        </Link>

        <div>
          <h1 className="font-display text-[25px] md:text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
            Adicionar Livro
          </h1>
          <p className="text-[13.5px] text-[var(--muted)] mt-1">
            Cadastro manual: informe ao menos o título e um Autor. Todos os demais campos são
            opcionais.
          </p>
        </div>
      </header>

      {feedback && <StatusBanner tone={feedback.tone} message={feedback.message} />}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="soft-card rounded-[22px] p-5 sm:p-7 space-y-6"
      >
        <BookMetadataFields
          value={form}
          onChange={setForm}
          collapsibleDetails={true}
          idPrefix="add-book"
        />

        <fieldset className="space-y-2.5 pt-2 border-t border-[var(--border)]">
          <legend className="text-[13px] font-semibold text-[var(--ink-2)]">
            Prateleiras{' '}
            <span className="font-normal text-[var(--muted)]">
              (opcional, múltipla escolha)
            </span>
          </legend>
          <ShelfSelector
            shelves={shelves}
            selectedIds={selectedShelfIds}
            busy={saving}
            onToggle={handleToggleShelf}
            onCreateShelf={handleCreateInlineShelf}
            idPrefix="add-book"
          />
        </fieldset>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[var(--border)]">
          <Link
            to="/biblioteca"
            className="px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors"
          >
            Cancelar
          </Link>

          <button
            type="submit"
            disabled={saving}
            className="soft-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[14px] cursor-pointer"
          >
            <Check className="w-4 h-4" strokeWidth={2.5} />
            <span>{saving ? 'Salvando...' : 'Salvar Livro'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
