import { Sparkles, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import {
  formatSeriesVolume,
  parseSeriesVolumeInput,
  type DetectSeriesResponse,
  type DetectedKnownVolume,
} from '@shared/series';
import { Dialog } from './Dialog';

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
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = 'rename-series-error';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError('Informe o nome da Série.');
      inputRef.current?.focus();
      return;
    }
    setLocalError(null);
    await onSubmit(trimmed);
  }

  const displayedError = localError ?? errorMessage;

  return (
    <Dialog
      titleId="rename-series-modal-title"
      busy={busy}
      onClose={onClose}
      dialogClassName="soft-card rounded-[22px] w-full max-w-[440px] p-5 sm:p-6 space-y-4"
    >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="rename-series-modal-title"
              className="font-display text-[19px] font-bold text-[var(--ink)]"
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
            className="w-11 h-11 md:w-8 md:h-8 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 cursor-pointer"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="rename-series-input"
              className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
            >
              Nome da Série
            </label>
            <input
              ref={inputRef}
              id="rename-series-input"
              type="text"
              autoFocus
              required
              aria-invalid={Boolean(displayedError) || undefined}
              aria-describedby={displayedError ? errorId : undefined}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="Ex.: Crônicas de Duna"
              className={['soft-input', displayedError ? '!border-[var(--danger)]' : '']
                .filter(Boolean)
                .join(' ')}
            />
          </div>

          {displayedError && (
            <p id={errorId} role="alert" className="text-[13px] text-[var(--danger)] font-medium">
              {displayedError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--bg)] cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="soft-btn-primary min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Salvando...' : 'Salvar nome'}
            </button>
          </div>
        </form>
    </Dialog>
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
  const [invalidField, setInvalidField] = useState<'name' | 'volume' | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const volumeInputRef = useRef<HTMLInputElement>(null);
  const errorId = 'identify-series-error';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = seriesName.trim();
    if (!trimmed) {
      setLocalError('Informe o nome da Série.');
      setInvalidField('name');
      nameInputRef.current?.focus();
      return;
    }
    const parsedVol = parseSeriesVolumeInput(volumeInput);
    if (!parsedVol.ok) {
      setLocalError(parsedVol.message);
      setInvalidField('volume');
      volumeInputRef.current?.focus();
      return;
    }
    setLocalError(null);
    setInvalidField(null);
    await onConfirm({
      seriesName: trimmed,
      seriesVolume: parsedVol.value,
      knownVolumes: detection.knownVolumes,
    });
  }

  const displayedError = localError ?? errorMessage;

  return (
    <Dialog
      titleId="identify-series-modal-title"
      busy={busy}
      onClose={onClose}
      dialogClassName="soft-card rounded-[22px] w-full max-w-[460px] p-5 sm:p-6 space-y-4"
    >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[var(--soft)] text-[var(--accent-dark)]">
              <Sparkles aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Sugerido</span>
            </div>
            <h2
              id="identify-series-modal-title"
              className="font-display text-[19px] font-bold text-[var(--ink)]"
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
            className="w-11 h-11 md:w-8 md:h-8 rounded-lg text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] grid place-items-center shrink-0 cursor-pointer"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-3">
            <div>
              <label
                htmlFor="identify-series-name"
                className="block text-[13px] font-semibold text-[var(--ink-2)] mb-1.5"
              >
                Série
              </label>
              <input
                ref={nameInputRef}
                id="identify-series-name"
                type="text"
                required
                aria-invalid={invalidField === 'name' || undefined}
                aria-describedby={invalidField === 'name' && displayedError ? errorId : undefined}
                value={seriesName}
                onChange={(event) => {
                  setSeriesName(event.target.value);
                  if (localError) setLocalError(null);
                  if (invalidField === 'name') setInvalidField(null);
                }}
                className={['soft-input', invalidField === 'name' ? '!border-[var(--danger)]' : '']
                  .filter(Boolean)
                  .join(' ')}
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
                ref={volumeInputRef}
                id="identify-series-volume"
                type="text"
                inputMode="decimal"
                aria-invalid={invalidField === 'volume' || undefined}
                aria-describedby={invalidField === 'volume' && displayedError ? errorId : undefined}
                value={volumeInput}
                onChange={(event) => {
                  setVolumeInput(event.target.value);
                  if (localError) setLocalError(null);
                  if (invalidField === 'volume') setInvalidField(null);
                }}
                placeholder="Ex.: 1,5"
                className={['soft-input', invalidField === 'volume' ? '!border-[var(--danger)]' : '']
                  .filter(Boolean)
                  .join(' ')}
              />
            </div>
          </div>

          {detection.knownVolumes.length > 0 && (
            <p className="text-[12px] text-[var(--muted)]">
              Também foram encontrados{' '}
              <strong className="text-[var(--ink-2)]">{detection.knownVolumes.length}</strong>{' '}
              volumes conhecidos para acompanhar na tela da Série.
            </p>
          )}

          {displayedError && (
            <p id={errorId} role="alert" className="text-[13px] text-[var(--danger)] font-medium">
              {displayedError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--bg)] cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="soft-btn-primary min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Vinculando...' : 'Vincular Série'}
            </button>
          </div>
        </form>
    </Dialog>
  );
}
