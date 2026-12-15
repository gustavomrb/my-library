import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type {
  DetectSeriesResponse,
  DetectedKnownVolume,
  Series,
  SeriesKnownVolume,
} from '../../shared/series.js';
import { compareSeriesVolumes, normalizeSeriesName } from '../../shared/series.js';
import { normalizeSearchText } from '../../shared/text.js';
import type { AppDatabase } from '../db/client.js';
import {
  books,
  series,
  seriesKnownVolumes,
  type SeriesKnownVolumeRow,
  type SeriesRow,
} from '../db/schema/index.js';
import { searchBooksMetadata } from '../metadata/cascade.js';
import type { BookMetadataClient } from '../metadata/types.js';
import type { LlmProvider, SeriesDetectionInput } from './types.js';

type DbLike = Pick<AppDatabase, 'select' | 'insert' | 'update' | 'delete'>;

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
    externalRating: row.externalRating !== null ? Number(row.externalRating) : null,
    externalRatingsCount: row.externalRatingsCount,
    dismissed: row.dismissed,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function formatNumericVolume(volume: number | null | undefined): string | null {
  if (volume === null || volume === undefined) return null;
  return (Math.round(volume * 100) / 100).toFixed(2);
}

function titlesLookSimilar(expectedTitle: string, candidateTitle: string): boolean {
  const a = normalizeSearchText(expectedTitle);
  const b = normalizeSearchText(candidateTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  // Permite subtítulo no candidato (ex.: "O Poço da Ascensão: Livro 2"), mas evita
  // casar um título mais curto (ex.: "Duna") com outro volume da mesma Série ("Messias de Duna").
  return b.startsWith(`${a} `);
}

function authorsOverlap(expectedAuthors: readonly string[], candidateAuthors: readonly string[]): boolean {
  if (expectedAuthors.length === 0 || candidateAuthors.length === 0) return true;
  const expectedSet = expectedAuthors.map((author) => normalizeSearchText(author));
  return candidateAuthors.some((candidate) => {
    const normCandidate = normalizeSearchText(candidate);
    if (!normCandidate) return false;
    return expectedSet.some(
      (exp) =>
        exp === normCandidate ||
        exp.includes(normCandidate) ||
        normCandidate.includes(exp),
    );
  });
}

async function enrichKnownVolumeOpportunistically(
  metadataClient: BookMetadataClient,
  volume: { title: string; authors: string[]; volumeNumber: number | null },
  fallbackAuthors: readonly string[],
  language: string | null,
): Promise<DetectedKnownVolume> {
  const effectiveAuthors = volume.authors.length > 0 ? volume.authors : [...fallbackAuthors];
  const base: DetectedKnownVolume = {
    title: volume.title,
    authors: effectiveAuthors,
    volumeNumber: volume.volumeNumber,
    isbn: null,
    coverUrl: null,
    externalRating: null,
    externalRatingsCount: null,
  };

  try {
    const query = [volume.title, effectiveAuthors[0] ?? ''].filter(Boolean).join(' ').trim();
    if (!query) return base;
    const langFilter =
      language && normalizeSearchText(language).startsWith('portugues') ? 'pt' : 'all';
    const response = await searchBooksMetadata(metadataClient, query, langFilter);
    const match = response.results.find(
      (candidate) =>
        titlesLookSimilar(volume.title, candidate.title) &&
        authorsOverlap(effectiveAuthors, candidate.authors),
    );
    if (!match) {
      return base;
    }

    return {
      title: volume.title,
      authors: effectiveAuthors.length > 0 ? effectiveAuthors : match.authors,
      volumeNumber: volume.volumeNumber,
      isbn: match.isbn,
      coverUrl: match.coverUrl,
      externalRating: match.externalRating,
      externalRatingsCount: match.externalRatingsCount,
    };
  } catch {
    // Validação oportunista: falha nas bases externas nunca bloqueia a detecção da Série.
    return base;
  }
}

export async function detectSeriesWithValidation(
  llmProvider: LlmProvider,
  metadataClient: BookMetadataClient,
  input: SeriesDetectionInput,
): Promise<DetectSeriesResponse> {
  // Constrói um objeto novo garantindo que APENAS título, Autores e idioma cheguem ao LLM.
  const strictInput: SeriesDetectionInput = {
    title: input.title.trim(),
    authors: input.authors.map((a) => a.trim()).filter(Boolean),
    language: input.language?.trim() || null,
  };

  const detected = await llmProvider.detectSeries(strictInput);
  const seriesName = detected.seriesName?.trim() || null;

  if (!seriesName || normalizeSeriesName(seriesName).length === 0) {
    return {
      found: false,
      seriesName: null,
      volumeNumber: null,
      knownVolumes: [],
    };
  }

  const dedupedRaw: Array<{ title: string; authors: string[]; volumeNumber: number | null }> = [];
  const seenKeys = new Set<string>();
  for (const item of detected.knownVolumes) {
    const title = item.title.trim();
    if (!title) continue;
    const key = `${normalizeSearchText(title)}::${item.volumeNumber ?? ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    dedupedRaw.push({
      title,
      authors: item.authors.map((a) => a.trim()).filter(Boolean),
      volumeNumber:
        item.volumeNumber !== null && Number.isFinite(item.volumeNumber) && item.volumeNumber >= 0
          ? Math.round(item.volumeNumber * 100) / 100
          : null,
    });
  }

  const enriched = await Promise.all(
    dedupedRaw.slice(0, 30).map((vol) =>
      enrichKnownVolumeOpportunistically(
        metadataClient,
        vol,
        strictInput.authors,
        strictInput.language,
      ),
    ),
  );

  enriched.sort(compareSeriesVolumes);

  return {
    found: true,
    seriesName,
    volumeNumber:
      detected.volumeNumber !== null &&
      Number.isFinite(detected.volumeNumber) &&
      detected.volumeNumber >= 0
        ? Math.round(detected.volumeNumber * 100) / 100
        : null,
    knownVolumes: enriched,
  };
}

export async function findOrCreateSeriesByName(
  tx: DbLike,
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

export async function verifySeriesExists(tx: DbLike, seriesId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: series.id })
    .from(series)
    .where(eq(series.id, seriesId))
    .limit(1);
  return rows.length > 0;
}

function findMatchingKnownVolume(
  existingRows: SeriesKnownVolumeRow[],
  incoming: DetectedKnownVolume,
): SeriesKnownVolumeRow | undefined {
  const incomingTitle = normalizeSearchText(incoming.title);
  return existingRows.find((row) => {
    if (normalizeSearchText(row.title) === incomingTitle) {
      return true;
    }
    if (
      incoming.volumeNumber !== null &&
      row.volumeNumber !== null &&
      Math.abs(Number(row.volumeNumber) - incoming.volumeNumber) < 0.001
    ) {
      return true;
    }
    return false;
  });
}

export async function upsertKnownVolumesForSeries(
  tx: DbLike,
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
      const nextRating =
        incoming.externalRating !== null
          ? incoming.externalRating.toFixed(2)
          : match.externalRating;
      const nextRatingsCount = incoming.externalRatingsCount ?? match.externalRatingsCount;
      const nextVolume =
        incoming.volumeNumber !== null
          ? formatNumericVolume(incoming.volumeNumber)
          : match.volumeNumber;
      const nextAuthors = incoming.authors.length > 0 ? incoming.authors : match.authors;

      const changed =
        nextIsbn !== match.isbn ||
        nextCoverUrl !== match.coverUrl ||
        nextRating !== match.externalRating ||
        nextRatingsCount !== match.externalRatingsCount ||
        nextVolume !== match.volumeNumber;

      if (changed) {
        await tx
          .update(seriesKnownVolumes)
          .set({
            authors: nextAuthors,
            volumeNumber: nextVolume,
            isbn: nextIsbn,
            coverUrl: nextCoverUrl,
            externalRating: nextRating,
            externalRatingsCount: nextRatingsCount,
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
        externalRating:
          incoming.externalRating !== null ? incoming.externalRating.toFixed(2) : null,
        externalRatingsCount: incoming.externalRatingsCount ?? null,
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

export async function cleanupOrphanSeries(tx: DbLike, seriesId: string | null): Promise<boolean> {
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
