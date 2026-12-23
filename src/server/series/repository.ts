import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { normalizeExternalRatingFields } from '../../shared/metadata-providers.js';
import type {
  DetectedKnownVolume,
  Series,
  SeriesKnownVolume,
} from '../../shared/series.js';
import { normalizeSeriesName } from '../../shared/series.js';
import { normalizeSearchText } from '../../shared/text.js';
import type { AppDatabase } from '../db/client.js';
import {
  books,
  series,
  seriesKnownVolumes,
  type SeriesKnownVolumeRow,
  type SeriesRow,
} from '../db/schema/index.js';

export type SeriesDbLike = Pick<AppDatabase, 'select' | 'insert' | 'update' | 'delete'>;

export function serializeSeries(row: SeriesRow): Series {
  return {
    id: row.id,
    name: row.name,
    normalizedName: row.normalizedName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeSeriesKnownVolume(row: SeriesKnownVolumeRow): SeriesKnownVolume {
  return {
    id: row.id,
    seriesId: row.seriesId,
    title: row.title,
    authors: row.authors,
    volumeNumber: row.volumeNumber !== null ? Number(row.volumeNumber) : null,
    isbn: row.isbn,
    coverUrl: row.coverUrl,
    ...normalizeExternalRatingFields({
      externalRating: row.externalRating !== null ? Number(row.externalRating) : null,
      externalRatingsCount: row.externalRatingsCount,
      externalRatingSource: row.externalRatingSource,
    }),
    externalProvider: row.externalWorkId ? row.externalProvider : null,
    externalWorkId: row.externalWorkId ?? null,
    dismissed: row.dismissed,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function formatNumericVolume(volume: number | null | undefined): string | null {
  if (volume === null || volume === undefined) return null;
  return (Math.round(volume * 100) / 100).toFixed(2);
}

export function findMatchingKnownVolume(
  candidates: readonly SeriesKnownVolumeRow[],
  target: { title: string; volumeNumber: number | string | null },
): SeriesKnownVolumeRow | undefined {
  const targetTitle = normalizeSearchText(target.title);
  const targetVol =
    target.volumeNumber !== null && target.volumeNumber !== undefined
      ? Number(target.volumeNumber)
      : null;

  return candidates.find((row) => {
    if (normalizeSearchText(row.title) === targetTitle) {
      return true;
    }
    if (
      targetVol !== null &&
      row.volumeNumber !== null &&
      Math.abs(Number(row.volumeNumber) - targetVol) < 0.001
    ) {
      return true;
    }
    return false;
  });
}

export async function findOrCreateSeriesByName(
  tx: SeriesDbLike,
  rawName: string,
  now: Date,
): Promise<SeriesRow> {
  const name = rawName.trim();
  const normalizedName = normalizeSeriesName(name);

  const existing = await tx
    .select()
    .from(series)
    .where(eq(series.normalizedName, normalizedName))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const id = crypto.randomUUID();
  const inserted = await tx
    .insert(series)
    .values({
      id,
      name,
      normalizedName,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: series.normalizedName })
    .returning();

  if (inserted[0]) {
    return inserted[0];
  }

  const raced = await tx
    .select()
    .from(series)
    .where(eq(series.normalizedName, normalizedName))
    .limit(1);

  if (!raced[0]) {
    throw new Error('Não foi possível criar ou localizar a Série.');
  }
  return raced[0];
}

export async function verifySeriesExists(tx: SeriesDbLike, seriesId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: series.id })
    .from(series)
    .where(eq(series.id, seriesId))
    .limit(1);
  return rows.length > 0;
}

export type ResolvedBookSeriesLink =
  | { ok: true; changed: boolean; seriesId: string | null }
  | { ok: false; kind: 'invalid_series' };

export async function resolveBookSeriesLink(
  tx: SeriesDbLike,
  input: { seriesName?: string | null; seriesId?: string | null },
  currentSeriesId: string | null,
  now: Date,
): Promise<ResolvedBookSeriesLink> {
  if (input.seriesName !== undefined) {
    if (input.seriesName === null) {
      return { ok: true, changed: true, seriesId: null };
    }
    const linked = await findOrCreateSeriesByName(tx, input.seriesName, now);
    return { ok: true, changed: true, seriesId: linked.id };
  }

  if (input.seriesId !== undefined) {
    if (input.seriesId === null) {
      return { ok: true, changed: true, seriesId: null };
    }
    const exists = await verifySeriesExists(tx, input.seriesId);
    if (!exists) {
      return { ok: false, kind: 'invalid_series' };
    }
    return { ok: true, changed: true, seriesId: input.seriesId };
  }

  return { ok: true, changed: false, seriesId: currentSeriesId };
}

export async function upsertKnownVolumesForSeries(
  tx: SeriesDbLike,
  seriesId: string,
  volumes: readonly DetectedKnownVolume[],
  now: Date,
): Promise<{ addedCount: number; updatedCount: number }> {
  if (volumes.length === 0) {
    return { addedCount: 0, updatedCount: 0 };
  }

  const existingRows = await tx
    .select()
    .from(seriesKnownVolumes)
    .where(eq(seriesKnownVolumes.seriesId, seriesId));

  let addedCount = 0;
  let updatedCount = 0;

  for (const incoming of volumes) {
    const match = findMatchingKnownVolume(existingRows, incoming);
    if (match) {
      // Preserva o estado dismissed para nunca ressuscitar um volume dispensado.
      const nextIsbn = incoming.isbn ?? match.isbn;
      const nextCoverUrl = incoming.coverUrl ?? match.coverUrl;
      const nextRatingFields = normalizeExternalRatingFields(
        incoming.externalRating !== null
          ? {
              externalRating: incoming.externalRating.toFixed(2),
              externalRatingsCount: incoming.externalRatingsCount,
              externalRatingSource: incoming.externalRatingSource,
            }
          : match,
      );
      const nextExternalWorkId = incoming.externalWorkId ?? match.externalWorkId;
      const nextExternalProvider = incoming.externalWorkId
        ? (incoming.externalProvider ?? match.externalProvider ?? 'hardcover')
        : match.externalProvider;
      const nextVolume =
        incoming.volumeNumber !== null
          ? formatNumericVolume(incoming.volumeNumber)
          : match.volumeNumber;
      const nextAuthors = incoming.authors.length > 0 ? incoming.authors : match.authors;

      const changed =
        nextIsbn !== match.isbn ||
        nextCoverUrl !== match.coverUrl ||
        nextRatingFields.externalRating !== match.externalRating ||
        nextRatingFields.externalRatingsCount !== match.externalRatingsCount ||
        nextRatingFields.externalRatingSource !== match.externalRatingSource ||
        nextExternalProvider !== match.externalProvider ||
        nextExternalWorkId !== match.externalWorkId ||
        nextVolume !== match.volumeNumber;

      if (changed) {
        await tx
          .update(seriesKnownVolumes)
          .set({
            authors: nextAuthors,
            volumeNumber: nextVolume,
            isbn: nextIsbn,
            coverUrl: nextCoverUrl,
            ...nextRatingFields,
            externalProvider: nextExternalProvider,
            externalWorkId: nextExternalWorkId,
            updatedAt: now,
          })
          .where(eq(seriesKnownVolumes.id, match.id));
        updatedCount += 1;
      }
      continue;
    }

    const inserted = await tx
      .insert(seriesKnownVolumes)
      .values({
        id: crypto.randomUUID(),
        seriesId,
        title: incoming.title,
        authors: incoming.authors,
        volumeNumber: formatNumericVolume(incoming.volumeNumber),
        isbn: incoming.isbn ?? null,
        coverUrl: incoming.coverUrl ?? null,
        ...normalizeExternalRatingFields({
          externalRating:
            incoming.externalRating !== null ? incoming.externalRating.toFixed(2) : null,
          externalRatingsCount: incoming.externalRatingsCount,
          externalRatingSource: incoming.externalRatingSource,
        }),
        externalProvider: incoming.externalWorkId ? (incoming.externalProvider ?? null) : null,
        externalWorkId: incoming.externalWorkId ?? null,
        dismissed: false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (inserted[0]) {
      existingRows.push(inserted[0]);
      addedCount += 1;
    }
  }

  return { addedCount, updatedCount };
}

export async function cleanupOrphanSeries(
  tx: SeriesDbLike,
  seriesId: string | null,
): Promise<boolean> {
  if (!seriesId) return false;
  const remaining = await tx
    .select({ id: books.id })
    .from(books)
    .where(eq(books.seriesId, seriesId))
    .limit(1);

  if (remaining.length > 0) {
    return false;
  }

  await tx.delete(series).where(eq(series.id, seriesId));
  return true;
}
