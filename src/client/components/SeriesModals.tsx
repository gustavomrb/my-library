import { Sparkles, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  formatSeriesVolume,
  parseSeriesVolumeInput,
  type DetectSeriesResponse,
  type DetectedKnownVolume,
} from '@shared/series';

interface RenameSeriesModalProps {
  initialName: string;
  busy: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (nextName: string) => Promise<void> | void;
}

export function RenameSeriesModal({
  initialName,
  busy,
  errorMessage,
  onClose,
  onSubmit,
}: RenameSeriesModalProps) {
  const [name, setName] = useState(initialName);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError('Informe o nome da Série.');
      return;
    }
    setLocalError(null);
    await onSubmit(trimmed);
  }

  const displayedError = localError ?? errorMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-series-modal-title"
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="soft-card rounded-[22px] w-full max-w-[440px] p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="rename-series-modal-title"
              className="font-display text-[18px] font-bold text-[var(--ink)]"
            >
              Renomear Série
            </h2>
            <p className="text-[13px] text-[var(--muted)] mt-1">
              Se o novo nome coincidir com outra Série existente, as duas serão unificadas
              automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="w-8 h-8 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="rename-series-input"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Nome da Série
            </label>
            <input
              id="rename-series-input"
              type="text"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex.: Crônicas de Duna"
              className="soft-input"
            />
          </div>

          {displayedError && (
            <p role="alert" className="text-[13px] text-[var(--danger)] font-medium">
              {displayedError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-xl text-[13.5px] font-semibold border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--bg)] cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="soft-btn-primary px-4 py-2 text-[13.5px] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Salvando...' : 'Salvar nome'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface IdentifySeriesModalProps {
  detection: DetectSeriesResponse;
  busy: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    seriesName: string;
    seriesVolume: number | null;
    knownVolumes: DetectedKnownVolume[];
  }) => Promise<void> | void;
}

export function IdentifySeriesModal({
  detection,
  busy,
  errorMessage,
  onClose,
  onConfirm,
}: IdentifySeriesModalProps) {
  const [seriesName, setSeriesName] = useState(detection.seriesName ?? '');
  const [volumeInput, setVolumeInput] = useState(
    detection.volumeNumber !== null ? formatSeriesVolume(detection.volumeNumber) : '',
  );
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = seriesName.trim();
    if (!trimmed) {
      setLocalError('Informe o nome da Série.');
      return;
    }
    const parsedVol = parseSeriesVolumeInput(volumeInput);
    if (!parsedVol.ok) {
      setLocalError(parsedVol.message);
      return;
    }
    setLocalError(null);
    await onConfirm({
      seriesName: trimmed,
      seriesVolume: parsedVol.value,
      knownVolumes: detection.knownVolumes,
    });
  }

  const displayedError = localError ?? errorMessage;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="identify-series-modal-title"
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="soft-card rounded-[22px] w-full max-w-[460px] p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sugerido</span>
            </div>
            <h2
              id="identify-series-modal-title"
              className="font-display text-[18px] font-bold text-[var(--ink)]"
            >
              Série identificada
            </h2>
            <p className="text-[13px] text-[var(--muted)]">
              Revise o vínculo sugerido antes de salvar neste Livro.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="w-8 h-8 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-3">
            <div>
              <label
                htmlFor="identify-series-name"
                className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
              >
                Série
              </label>
              <input
                id="identify-series-name"
                type="text"
                value={seriesName}
                onChange={(event) => setSeriesName(event.target.value)}
                className="soft-input"
              />
            </div>

            <div>
              <label
                htmlFor="identify-series-volume"
                className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
              >
                Volume
              </label>
              <input
                id="identify-series-volume"
                type="text"
                inputMode="decimal"
                value={volumeInput}
                onChange={(event) => setVolumeInput(event.target.value)}
                placeholder="Ex.: 1,5"
                className="soft-input"
              />
            </div>
          </div>

          {detection.knownVolumes.length > 0 && (
            <p className="text-[12.5px] text-[var(--muted)]">
              Também foram encontrados{' '}
              <strong className="text-[var(--ink-2)]">{detection.knownVolumes.length}</strong>{' '}
              volumes conhecidos para acompanhar na tela da Série.
            </p>
          )}

          {displayedError && (
            <p role="alert" className="text-[13px] text-[var(--danger)] font-medium">
              {displayedError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-xl text-[13.5px] font-semibold border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--bg)] cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="soft-btn-primary px-4 py-2 text-[13.5px] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Vinculando...' : 'Vincular Série'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
