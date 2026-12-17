import { z } from 'zod';

export const METADATA_PROVIDERS = [
  'hardcover',
  'google_books',
  'brasilapi',
  'open_library',
] as const;

export type MetadataProvider = (typeof METADATA_PROVIDERS)[number];

export const METADATA_PROVIDER_LABELS: Record<MetadataProvider, string> = {
  hardcover: 'Hardcover',
  google_books: 'Google Books',
  brasilapi: 'BrasilAPI',
  open_library: 'Open Library',
};

export function formatMetadataProviderLabel(
  provider: MetadataProvider | null | undefined,
): string | null {
  if (!provider) return null;
  return METADATA_PROVIDER_LABELS[provider] ?? null;
}

export const optionalExternalRatingSourceSchema = z
  .union([
    z.enum(METADATA_PROVIDERS, {
      error: 'Informe uma fonte de Média externa válida.',
    }),
    z.null(),
  ])
  .optional();
