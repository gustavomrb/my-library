import { Camera, PenLine, ScanBarcode, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  getBarcodeScanner,
  type BarcodeScannerError,
  type BarcodeScannerSession,
} from '../lib/barcode-scanner';
import { Dialog } from './Dialog';
import { StatusBanner } from './StatusBanner';

export interface BarcodeScannerModalProps {
  open: boolean;
  busyIsbn: string | null;
  statusBanner?: { tone: 'success' | 'error' | 'info'; message: string } | null;
  onDetected: (code: string) => void;
  onClose: () => void;
  onFallbackManual: () => void;
}

export function BarcodeScannerModal({
  open,
  busyIsbn,
  statusBanner = null,
  onDetected,
  onClose,
  onFallbackManual,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectedRef = useRef(onDetected);
  const [scannerError, setScannerError] = useState<BarcodeScannerError | null>(null);
  const [starting, setStarting] = useState(false);

  onDetectedRef.current = onDetected;

  useEffect(() => {
    if (!open || busyIsbn) return;

    const videoElement = videoRef.current;
    if (!videoElement) return;

    let cancelled = false;
    let session: BarcodeScannerSession | null = null;
    setScannerError(null);
    setStarting(true);

    const scanner = getBarcodeScanner();
    void scanner
      .start({
        videoElement,
        onDetected: (code) => {
          if (cancelled) return;
          onDetectedRef.current(code);
        },
        onError: (error) => {
          if (cancelled) return;
          setStarting(false);
          setScannerError(error);
        },
      })
      .then((startedSession) => {
        if (cancelled) {
          startedSession.stop();
          return;
        }
        session = startedSession;
        setStarting(false);
      })
      .catch(() => {
        if (cancelled) return;
        setStarting(false);
        setScannerError({
          code: 'unknown',
          message:
            'Não foi possível iniciar a câmera. Você pode tentar novamente ou cadastrar manualmente.',
        });
      });

    return () => {
      cancelled = true;
      session?.stop();
    };
  }, [open, busyIsbn]);

  if (!open) return null;

  return (
    <Dialog
      open={open}
      ariaLabel="Escanear código de barras"
      busy={Boolean(busyIsbn)}
      onClose={onClose}
      backdropClassName="bg-[var(--scrim-strong)]"
      dialogClassName="soft-card w-full max-w-[480px] rounded-[24px] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-modal)]"
    >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-[19px] font-bold text-[var(--ink)] flex items-center gap-2">
              <ScanBarcode aria-hidden="true" className="w-5 h-5 text-[var(--accent-dark)]" />
              <span>Escanear código de barras</span>
            </h2>
            <p className="text-[13px] text-[var(--muted)]">
              Aponte a câmera traseira para o código ISBN (EAN-13) na contracapa do Livro.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(busyIsbn)}
            aria-label="Fechar leitor"
            className="w-11 h-11 md:w-9 md:h-9 rounded-xl text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)] grid place-items-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {statusBanner && (
          <StatusBanner tone={statusBanner.tone} message={statusBanner.message} />
        )}

        {scannerError ? (
          <div className="space-y-4">
            <StatusBanner tone="error" message={scannerError.message} />
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] md:min-h-0 px-4 py-2 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={onFallbackManual}
                className="soft-btn-primary inline-flex items-center gap-1.5 min-h-[44px] md:min-h-0 px-4 py-2 text-[13px] cursor-pointer"
              >
                <PenLine aria-hidden="true" className="w-4 h-4" />
                <span>Cadastrar manualmente</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-[18px] bg-[var(--camera-surface)] aspect-[4/3] flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                aria-label="Visualização da câmera para leitura de código de barras"
                className="w-full h-full object-cover"
              />

              {/* Moldura de orientação EAN-13 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
              >
                <div className="relative w-full max-w-[300px] h-[112px] rounded-2xl border-2 border-[var(--surface)]/80 shadow-[0_0_0_9999px_var(--camera-frame-mask)]">
                  <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-[2px] bg-[var(--accent)]/90 rounded-full" />
                </div>
              </div>

              {(starting || busyIsbn) && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--camera-scrim)] text-[var(--surface)] px-4 text-center"
                >
                  <Camera aria-hidden="true" className="w-6 h-6 animate-pulse" />
                  <p className="text-[14px] font-medium">
                    {busyIsbn
                      ? `Consultando ISBN ${busyIsbn} nas bases externas...`
                      : 'Iniciando câmera traseira...'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <p className="text-[12px] text-[var(--muted)]">
                Formato aceito: <strong className="text-[var(--ink-2)]">EAN-13 (ISBN)</strong>
              </p>
              <button
                type="button"
                onClick={onClose}
                disabled={Boolean(busyIsbn)}
                className="min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
    </Dialog>
  );
}
