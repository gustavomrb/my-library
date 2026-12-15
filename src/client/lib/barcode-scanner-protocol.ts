export interface DetectFrameRequest {
  image: ImageBitmap | ImageData;
}

export interface DetectFrameResponse {
  code: string | null;
  error?: string;
}

export function isEan13(value: string): boolean {
  return /^\d{13}$/.test(value.trim());
}
