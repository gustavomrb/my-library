import { BarcodeDetector, setZXingModuleOverrides } from 'barcode-detector/ponyfill';
import zxingReaderWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import {
  isEan13,
  type DetectFrameRequest,
  type DetectFrameResponse,
} from './barcode-scanner-protocol';

interface WorkerGlobalLike {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<DetectFrameRequest>) => void,
  ): void;
  postMessage(message: DetectFrameResponse): void;
}

const workerScope = self as unknown as WorkerGlobalLike;

setZXingModuleOverrides({
  locateFile: (path, prefix) => (path.endsWith('.wasm') ? zxingReaderWasmUrl : prefix + path),
});

let detector: BarcodeDetector | null = null;

function getDetector(): BarcodeDetector {
  if (!detector) {
    detector = new BarcodeDetector({ formats: ['ean_13'] });
  }
  return detector;
}

workerScope.addEventListener('message', async (event) => {
  const { image } = event.data;

  try {
    const detected = await getDetector().detect(image);
    const match = detected.find((barcode) => isEan13(barcode.rawValue));
    workerScope.postMessage({
      code: match ? match.rawValue.trim() : null,
    });
  } catch (error) {
    workerScope.postMessage({
      code: null,
      error:
        error instanceof Error
          ? error.message
          : 'Erro ao processar imagem do código de barras.',
    });
  } finally {
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
      image.close();
    }
  }
});
