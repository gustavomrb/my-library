import { Camera, PenLine, ScanBarcode, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  getBarcodeScanner,
  type BarcodeScannerError,
  type BarcodeScannerSession,
} from '../lib/barcode-scanner';
import { StatusBanner } from './StatusBanner';

export interface BarcodeScannerModalProps {
  open: boolean;
  busyIsbn: string | null;
  onDetected: (code: string) => void;
  onClose: () => void;
  onFallbackManual: () => void;
}

export function BarcodeScannerModal({
  open,
  busyIsbn,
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
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busyIsbn) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, busyIsbn, onClose]);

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
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Escanear código de barras"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
    >
      <div className="soft-card w-full max-w-[480px] rounded-[24px] p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-[19px] font-bold text-[var(--ink)] flex items-center gap-2">
              <ScanBarcode className="w-5 h-5 text-[var(--accent-dark)]" />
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
            className="p-2 rounded-xl text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {scannerError ? (
          <div className="space-y-4">
            <StatusBanner tone="error" message={scannerError.message} />
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-[13.5px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={onFallbackManual}
                className="soft-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13.5px] cursor-pointer"
              >
                <PenLine className="w-4 h-4" />
                <span>Cadastrar manualmente</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-[18px] bg-[#191417] aspect-[4/3] flex items-center justify-center">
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
                <div className="relative w-full max-w-[300px] h-[112px] rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(25,20,23,0.38)]">
                  <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-[2px] bg-[var(--accent)]/90 rounded-full" />
                </div>
              </div>

              {(starting || busyIsbn) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#191417]/75 text-white px-4 text-center">
                  <Camera className="w-6 h-6 animate-pulse" />
                  <p className="text-[13.5px] font-medium">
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
                className="px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--border)] hover:bg-[var(--bg)] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
