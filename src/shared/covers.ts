import { z } from 'zod';
import type { MetadataProvider } from './metadata.js';

export const MAX_COVER_UPLOAD_BYTES = 300 * 1024;
export const TARGET_COVER_COMPRESSION_BYTES = 80 * 1024;
export const MAX_COVER_WIDTH_PX = 600;

export const ALLOWED_COVER_CONTENT_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png',
] as const;

export type AllowedCoverContentType = (typeof ALLOWED_COVER_CONTENT_TYPES)[number];

export const COVER_EXTENSION_BY_CONTENT_TYPE: Record<AllowedCoverContentType, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export function isAllowedCoverContentType(
  contentType: string,
): contentType is AllowedCoverContentType {
  return (ALLOWED_COVER_CONTENT_TYPES as readonly string[]).includes(contentType);
}

export const bookCoversQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Informe um título, Autor ou ISBN para buscar capas.')
    .max(200, 'O termo de busca pode ter no máximo 200 caracteres.'),
});

export interface ExternalCoverOption {
  id: string;
  provider: MetadataProvider;
  title: string;
  authors: string[];
  coverUrl: string;
  publishedYear: number | null;
  language: string | null;
}

export interface BookCoversResponse {
  query: string;
  results: ExternalCoverOption[];
  providersUsed: MetadataProvider[];
  warning?: string;
}
