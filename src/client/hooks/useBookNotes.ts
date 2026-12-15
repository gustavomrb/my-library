import { useCallback, useState } from 'react';
import { sortNotesNewestFirst, type Note, type NoteFilter } from '@shared/notes';
import type { NoteFormPayload } from '../components/NoteModals';
import type { StatusBannerProps } from '../components/StatusBanner';
import { createBookNote, deleteNote, updateNote } from '../lib/notes-api';

export type BookNoteModalState =
  | { kind: 'create' }
  | { kind: 'edit'; note: Note }
  | { kind: 'delete'; note: Note }
  | null;

function hasBothNoteTypes(items: Note[]): boolean {
  let hasPensamento = false;
  let hasCitacao = false;
  for (const item of items) {
    if (item.type === 'pensamento') hasPensamento = true;
    else if (item.type === 'citacao') hasCitacao = true;
    if (hasPensamento && hasCitacao) return true;
  }
  return false;
}

interface UseBookNotesOptions {
  bookId: string | null;
  onFeedback: (banner: StatusBannerProps) => void;
  onNoteCreated?: () => void;
}

export function useBookNotes({ bookId, onFeedback, onNoteCreated }: UseBookNotesOptions) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [filter, setFilter] = useState<NoteFilter>('todas');
  const [modal, setModal] = useState<BookNoteModalState>(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadNotes = useCallback((initialNotes: Note[]) => {
    setNotes(sortNotesNewestFirst(initialNotes));
    setFilter('todas');
    setModal(null);
    setModalError(null);
  }, []);

  const openCreateModal = useCallback(() => {
    setModalError(null);
    setModal({ kind: 'create' });
  }, []);

  const openEditModal = useCallback((note: Note) => {
    setModalError(null);
    setModal({ kind: 'edit', note });
  }, []);

  const openDeleteModal = useCallback((note: Note) => {
    setModalError(null);
    setModal({ kind: 'delete', note });
  }, []);

  const closeModal = useCallback(() => {
    setModalError(null);
    setModal(null);
  }, []);

  const handleCreate = useCallback(
    async (payload: NoteFormPayload) => {
      if (!bookId) return;
      setBusy(true);
      setModalError(null);
      const result = await createBookNote(bookId, payload);
      setBusy(false);

      if (!result.ok) {
        setModalError(result.message);
        return;
      }

      const created = result.data;
      setNotes((prev) => {
        const next = sortNotesNewestFirst([created, ...prev]);
        setFilter((currentFilter) => {
          if (!hasBothNoteTypes(next)) return 'todas';
          if (currentFilter !== 'todas' && currentFilter !== created.type) return 'todas';
          return currentFilter;
        });
        return next;
      });
      setModal(null);
      onNoteCreated?.();
      onFeedback({ tone: 'success', message: 'Anotação salva.' });
    },
    [bookId, onFeedback, onNoteCreated],
  );

  const handleUpdate = useCallback(
    async (payload: NoteFormPayload) => {
      if (modal?.kind !== 'edit') return;
      const targetId = modal.note.id;
      setBusy(true);
      setModalError(null);
      const result = await updateNote(targetId, payload);
      setBusy(false);

      if (!result.ok) {
        setModalError(result.message);
        return;
      }

      const updated = result.data;
      setNotes((prev) => {
        const next = sortNotesNewestFirst(
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
        setFilter((currentFilter) => {
          if (!hasBothNoteTypes(next)) return 'todas';
          if (currentFilter !== 'todas' && currentFilter !== updated.type) return 'todas';
          return currentFilter;
        });
        return next;
      });
      setModal(null);
      onFeedback({ tone: 'success', message: 'Anotação atualizada.' });
    },
    [modal, onFeedback],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (modal?.kind !== 'delete') return;
    const targetId = modal.note.id;
    setBusy(true);
    const result = await deleteNote(targetId);
    setBusy(false);

    if (!result.ok) {
      setModal(null);
      onFeedback({ tone: 'error', message: result.message });
      return;
    }

    setNotes((prev) => {
      const next = prev.filter((item) => item.id !== targetId);
      if (!hasBothNoteTypes(next)) {
        setFilter('todas');
      }
      return next;
    });
    setModal(null);
    onFeedback({ tone: 'success', message: 'Anotação excluída.' });
  }, [modal, onFeedback]);

  return {
    notes,
    filter,
    setFilter,
    modal,
    busy,
    modalError,
    loadNotes,
    openCreateModal,
    openEditModal,
    openDeleteModal,
    closeModal,
    handleCreate,
    handleUpdate,
    handleConfirmDelete,
  };
}
