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

export interface ExternalRatingFields<TRating extends number | string = number> {
  externalRating: TRating | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
}

export function normalizeExternalRatingFields<TRating extends number | string = number>(input: {
  externalRating?: TRating | null;
  externalRatingsCount?: number | null;
  externalRatingSource?: MetadataProvider | null;
}): ExternalRatingFields<TRating> {
  const externalRating = input.externalRating ?? null;
  if (externalRating === null) {
    return {
      externalRating: null,
      externalRatingsCount: null,
      externalRatingSource: null,
    };
  }
  return {
    externalRating,
    externalRatingsCount: input.externalRatingsCount ?? null,
    externalRatingSource: input.externalRatingSource ?? null,
  };
}

export function resolvePatchedExternalRatingFields(
  existing: ExternalRatingFields<number>,
  patch: {
    externalRating?: number | null;
    externalRatingsCount?: number | null;
    externalRatingSource?: MetadataProvider | null;
  },
): ExternalRatingFields<number> {
  const nextRating =
    patch.externalRating !== undefined ? patch.externalRating : existing.externalRating;
  const nextRatingsCount =
    patch.externalRatingsCount !== undefined
      ? patch.externalRatingsCount
      : existing.externalRatingsCount;
  const nextRatingSource =
    patch.externalRatingSource !== undefined
      ? patch.externalRatingSource
      : patch.externalRating !== undefined
        ? null
        : existing.externalRatingSource;

  return normalizeExternalRatingFields({
    externalRating: nextRating,
    externalRatingsCount: nextRatingsCount,
    externalRatingSource: nextRatingSource,
  });
}
