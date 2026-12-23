import type { MetadataProvider } from './metadata-providers.js';
import type {
  DetectSeriesInput,
  DetectedKnownVolume,
  RenameSeriesInput,
} from './series.schemas.js';
import { normalizeSearchText } from './text.js';

export type { DetectSeriesInput, DetectedKnownVolume, RenameSeriesInput };

export const normalizeSeriesName = normalizeSearchText;

export interface Series {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SeriesKnownVolume {
  id: string;
  seriesId: string;
  title: string;
  authors: string[];
  volumeNumber: number | null;
  isbn: string | null;
  coverUrl: string | null;
  externalRating: number | null;
  externalRatingsCount: number | null;
  externalRatingSource: MetadataProvider | null;
  externalProvider: MetadataProvider | null;
  externalWorkId: string | null;
  dismissed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DetectSeriesResponse {
  found: boolean;
  seriesName: string | null;
  volumeNumber: number | null;
  knownVolumes: DetectedKnownVolume[];
  warning?: string;
}

export interface RenameSeriesResponse {
  series: Series;
  mergedFromId: string | null;
  movedBookIds: string[];
}

export interface RefreshSeriesResponse {
  series: Series;
  knownVolumes: SeriesKnownVolume[];
  addedCount: number;
  updatedCount: number;
  warning?: string;
}

export interface DismissKnownVolumeResponse {
  dismissedId: string;
  volume: SeriesKnownVolume;
}

export function formatSeriesVolume(volume: number): string {
  const rounded = Math.round(volume * 100) / 100;
  if (Number.isInteger(rounded)) {
    return String(rounded);
  }
  return String(rounded).replace('.', ',');
}

export function parseSeriesVolumeInput(
  raw: string,
): { ok: true; value: number | null } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return {
      ok: false,
      message: 'Informe um número de volume válido (ex.: 1, 0,5 ou 1,5).',
    };
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 9999.99) {
    return {
      ok: false,
      message: 'Informe um número de volume entre 0 e 9999,99.',
    };
  }
  return { ok: true, value: Math.round(parsed * 100) / 100 };
}

export function compareSeriesVolumes(
  a: { volumeNumber: number | null; title: string },
  b: { volumeNumber: number | null; title: string },
): number {
  const aHas = a.volumeNumber !== null;
  const bHas = b.volumeNumber !== null;
  if (aHas !== bHas) {
    return aHas ? -1 : 1;
  }
  if (a.volumeNumber !== null && b.volumeNumber !== null) {
    const diff = a.volumeNumber - b.volumeNumber;
    if (diff !== 0) return diff;
  }
  return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' });
}

function normalizeIsbnCompact(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9xX]/g, '').toUpperCase();
  return cleaned.length === 10 || cleaned.length === 13 ? cleaned : null;
}

export function isKnownVolumeInLibrary(
  knownVolume: Pick<SeriesKnownVolume, 'title' | 'isbn' | 'volumeNumber'>,
  seriesBooks: ReadonlyArray<{
    title: string;
    isbn: string | null;
    seriesVolume: number | null;
  }>,
): boolean {
  const knownIsbn = normalizeIsbnCompact(knownVolume.isbn);
  const knownTitle = normalizeSearchText(knownVolume.title);

  return seriesBooks.some((book) => {
    if (knownIsbn && book.isbn) {
      const bookIsbn = normalizeIsbnCompact(book.isbn);
      if (bookIsbn && bookIsbn === knownIsbn) {
        return true;
      }
    }
    if (knownTitle && normalizeSearchText(book.title) === knownTitle) {
      return true;
    }
    if (
      knownVolume.volumeNumber !== null &&
      book.seriesVolume !== null &&
      Math.abs(knownVolume.volumeNumber - book.seriesVolume) < 0.001
    ) {
      return true;
    }
    return false;
  });
}
