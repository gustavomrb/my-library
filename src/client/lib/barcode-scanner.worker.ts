import { BarcodeDetector } from 'barcode-detector/ponyfill';

interface DetectFrameRequest {
  id: number;
  image: ImageBitmap | ImageData;
}

interface DetectFrameResponse {
  id: number;
  code: string | null;
  error?: string;
}

interface WorkerGlobalLike {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<DetectFrameRequest>) => void,
  ): void;
  postMessage(message: DetectFrameResponse): void;
}

const workerScope = self as unknown as WorkerGlobalLike;

let detector: BarcodeDetector | null = null;

function getDetector(): BarcodeDetector {
  if (!detector) {
    detector = new BarcodeDetector({ formats: ['ean_13'] });
  }
  return detector;
}

function isEan13(value: string): boolean {
  return /^\d{13}$/.test(value.trim());
}

workerScope.addEventListener('message', async (event) => {
  const { id, image } = event.data;

  try {
    const detected = await getDetector().detect(image);
    const match = detected.find((barcode) => isEan13(barcode.rawValue));
    workerScope.postMessage({
      id,
      code: match ? match.rawValue.trim() : null,
    });
  } catch (error) {
    workerScope.postMessage({
      id,
      code: null,
      error: error instanceof Error ? error.message : 'Erro ao processar imagem do código de barras.',
    });
  } finally {
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
      image.close();
    }
  }
});
