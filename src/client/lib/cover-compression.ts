import {
  COVER_EXTENSION_BY_CONTENT_TYPE,
  MAX_COVER_UPLOAD_BYTES,
  MAX_COVER_WIDTH_PX,
  TARGET_COVER_COMPRESSION_BYTES,
  type AllowedCoverContentType,
} from '@shared/covers';

export interface CompressedCoverResult {
  blob: Blob;
  contentType: AllowedCoverContentType;
  width: number;
  height: number;
  filename: string;
}

interface LoadedImageSource {
  width: number;
  height: number;
  drawTo(ctx: CanvasRenderingContext2D, width: number, height: number): void;
  cleanup(): void;
}

async function loadImageSource(file: Blob): Promise<LoadedImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawTo(ctx, width, height) {
          ctx.drawImage(bitmap, 0, 0, width, height);
        },
        cleanup() {
          bitmap.close();
        },
      };
    } catch {
      // Fallback para HTMLImageElement abaixo
    }
  }

  return new Promise<LoadedImageSource>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        drawTo(ctx, width, height) {
          ctx.drawImage(img, 0, 0, width, height);
        },
        cleanup() {
          URL.revokeObjectURL(objectUrl);
        },
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler a imagem selecionada.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedCoverContentType,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<{ blob: Blob; contentType: AllowedCoverContentType } | null> {
  const webp = await canvasToBlob(canvas, 'image/webp', quality);
  if (webp && webp.type === 'image/webp' && webp.size > 0) {
    return { blob: webp, contentType: 'image/webp' };
  }

  const jpeg = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (jpeg && jpeg.size > 0) {
    return { blob: jpeg, contentType: 'image/jpeg' };
  }

  return null;
}

export async function compressCoverImage(
  file: Blob,
  maxWidth: number = MAX_COVER_WIDTH_PX,
): Promise<CompressedCoverResult> {
  const source = await loadImageSource(file);

  try {
    if (source.width <= 0 || source.height <= 0) {
      throw new Error('A imagem selecionada não possui dimensões válidas.');
    }

    const widthAttempts = [maxWidth, Math.min(maxWidth, 420)];
    const qualitySteps = [0.82, 0.72, 0.62, 0.5, 0.38];

    let bestCandidate: {
      blob: Blob;
      contentType: AllowedCoverContentType;
      width: number;
      height: number;
    } | null = null;

    for (const widthLimit of widthAttempts) {
      const scale = source.width > widthLimit ? widthLimit / source.width : 1;
      const targetWidth = Math.max(1, Math.round(source.width * scale));
      const targetHeight = Math.max(1, Math.round(source.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Não foi possível inicializar o compressor de imagem do navegador.');
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      source.drawTo(ctx, targetWidth, targetHeight);

      for (const quality of qualitySteps) {
        const encoded = await encodeCanvas(canvas, quality);
        if (!encoded) continue;

        if (!bestCandidate || encoded.blob.size < bestCandidate.blob.size) {
          bestCandidate = {
            blob: encoded.blob,
            contentType: encoded.contentType,
            width: targetWidth,
            height: targetHeight,
          };
        }

        if (encoded.blob.size <= TARGET_COVER_COMPRESSION_BYTES) {
          const ext = COVER_EXTENSION_BY_CONTENT_TYPE[encoded.contentType];
          return {
            blob: encoded.blob,
            contentType: encoded.contentType,
            width: targetWidth,
            height: targetHeight,
            filename: `capa.${ext}`,
          };
        }
      }

      if (bestCandidate && bestCandidate.blob.size <= MAX_COVER_UPLOAD_BYTES) {
        const ext = COVER_EXTENSION_BY_CONTENT_TYPE[bestCandidate.contentType];
        return {
          blob: bestCandidate.blob,
          contentType: bestCandidate.contentType,
          width: bestCandidate.width,
          height: bestCandidate.height,
          filename: `capa.${ext}`,
        };
      }
    }

    throw new Error(
      'Não foi possível comprimir a imagem para até 300 KB. Escolha outra foto mais leve.',
    );
  } finally {
    source.cleanup();
  }
}
