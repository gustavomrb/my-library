import type { Book } from './books.js';
import type { Note } from './notes.js';
import type { DismissedRecommendation } from './recommendations.js';
import type { Series, SeriesKnownVolume } from './series.js';
import type { BookShelf, Shelf } from './shelves.js';

export const LIBRARY_EXPORT_SCHEMA_VERSION = 1 as const;

export interface LibraryExportPayload {
  schemaVersion: typeof LIBRARY_EXPORT_SCHEMA_VERSION;
  exportedAt: string;
  books: Book[];
  notes: Note[];
  shelves: Shelf[];
  bookShelves: BookShelf[];
  series: Series[];
  seriesKnownVolumes: SeriesKnownVolume[];
  dismissedRecommendations: DismissedRecommendation[];
}
