import {
  isEan13,
  type DetectFrameRequest,
  type DetectFrameResponse,
} from './barcode-scanner-protocol';

export type BarcodeScannerErrorCode =
  | 'permission_denied'
  | 'camera_unavailable'
  | 'unsupported'
  | 'unknown';

export interface BarcodeScannerError {
  code: BarcodeScannerErrorCode;
  message: string;
}

export interface BarcodeScannerStartOptions {
  videoElement: HTMLVideoElement;
  onDetected: (code: string) => void;
  onError: (error: BarcodeScannerError) => void;
}

export interface BarcodeScannerSession {
  stop(): void;
}

export interface BarcodeScanner {
  start(options: BarcodeScannerStartOptions): Promise<BarcodeScannerSession>;
}

declare global {
  interface Window {
    __BARCODE_SCANNER_STUB__?: BarcodeScanner;
  }
}

const SCAN_INTERVAL_MS = 180;

function mapCameraError(error: unknown): BarcodeScannerError {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return {
        code: 'permission_denied',
        message:
          'Permissão de câmera negada. Autorize o acesso à câmera nas configurações do navegador ou cadastre o Livro manualmente.',
      };
    }
    if (
      error.name === 'NotFoundError' ||
      error.name === 'DevicesNotFoundError' ||
      error.name === 'NotReadableError' ||
      error.name === 'OverconstrainedError'
    ) {
      return {
        code: 'camera_unavailable',
        message:
          'Não foi possível acessar a câmera traseira neste dispositivo. Você pode buscar pelo título/ISBN ou cadastrar manualmente.',
      };
    }
  }

  return {
    code: 'unknown',
    message:
      'Não foi possível iniciar o leitor de código de barras. Tente novamente ou cadastre o Livro manualmente.',
  };
}

async function captureVideoFrame(
  videoElement: HTMLVideoElement,
  fallbackCanvas: HTMLCanvasElement,
): Promise<{ image: ImageBitmap | ImageData; transfer: Transferable[] } | null> {
  const width = videoElement.videoWidth;
  const height = videoElement.videoHeight;
  if (width <= 0 || height <= 0) return null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(videoElement);
      return { image: bitmap, transfer: [bitmap] };
    } catch {
      // Fallback para canvas (ex.: restrições em versões antigas do Safari)
    }
  }

  fallbackCanvas.width = width;
  fallbackCanvas.height = height;
  const ctx = fallbackCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(videoElement, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  return { image: imageData, transfer: [] };
}

export function createBrowserBarcodeScanner(): BarcodeScanner {
  return {
    async start({ videoElement, onDetected, onError }): Promise<BarcodeScannerSession> {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        onError({
          code: 'unsupported',
          message:
            'Este navegador não oferece acesso à câmera para leitura de código de barras. Use a busca ou o cadastro manual.',
        });
        return { stop() {} };
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (error) {
        onError(mapCameraError(error));
        return { stop() {} };
      }

      let stopped = false;
      let inFlight = false;
      let timerId: number | null = null;
      let worker: Worker | null = null;
      const fallbackCanvas = document.createElement('canvas');

      const stop = () => {
        if (stopped) return;
        stopped = true;
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        if (worker) {
          worker.terminate();
          worker = null;
        }
        for (const track of stream.getTracks()) {
          track.stop();
        }
        if (videoElement.srcObject === stream) {
          videoElement.srcObject = null;
        }
      };

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack && typeof videoTrack.applyConstraints === 'function') {
        try {
          await videoTrack.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          });
        } catch {
          // Nem todos os dispositivos expõem focusMode; mantém o foco padrão da câmera.
        }
      }

      try {
        videoElement.playsInline = true;
        videoElement.muted = true;
        videoElement.srcObject = stream;
        await videoElement.play();
      } catch (error) {
        stop();
        onError(mapCameraError(error));
        return { stop() {} };
      }

      try {
        worker = new Worker(new URL('./barcode-scanner.worker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        stop();
        onError({
          code: 'unsupported',
          message:
            'Não foi possível inicializar o leitor de código de barras neste navegador. Use a busca ou o cadastro manual.',
        });
        return { stop() {} };
      }

      const scheduleNextFrame = () => {
        if (stopped) return;
        timerId = window.setTimeout(() => {
          void processFrame();
        }, SCAN_INTERVAL_MS);
      };

      worker.addEventListener('message', (event: MessageEvent<DetectFrameResponse>) => {
        if (stopped) return;
        inFlight = false;
        const { code, error } = event.data;
        if (error) {
          stop();
          onError({
            code: 'unknown',
            message:
              'Ocorreu um erro ao decodificar o código de barras. Tente novamente ou cadastre manualmente.',
          });
          return;
        }
        if (code && isEan13(code)) {
          stop();
          onDetected(code.trim());
          return;
        }
        scheduleNextFrame();
      });

      worker.addEventListener('error', () => {
        if (stopped) return;
        stop();
        onError({
          code: 'unknown',
          message:
            'Ocorreu um erro ao decodificar o código de barras. Tente novamente ou cadastre manualmente.',
        });
      });

      const processFrame = async () => {
        if (stopped || inFlight || !worker) return;
        if (videoElement.readyState < 2 || videoElement.videoWidth === 0) {
          scheduleNextFrame();
          return;
        }

        inFlight = true;
        try {
          const captured = await captureVideoFrame(videoElement, fallbackCanvas);
          if (stopped || !worker) return;
          if (!captured) {
            inFlight = false;
            scheduleNextFrame();
            return;
          }
          const payload: DetectFrameRequest = { image: captured.image };
          worker.postMessage(payload, captured.transfer);
        } catch {
          inFlight = false;
          scheduleNextFrame();
        }
      };

      scheduleNextFrame();

      return { stop };
    },
  };
}

export function getBarcodeScanner(): BarcodeScanner {
  if (typeof window !== 'undefined' && window.__BARCODE_SCANNER_STUB__) {
    return window.__BARCODE_SCANNER_STUB__;
  }
  return createBrowserBarcodeScanner();
}
