import { asc, desc } from 'drizzle-orm';
import type { Book } from '../shared/books.js';
import type { Note } from '../shared/notes.js';
import type { DismissedRecommendation } from '../shared/recommendations.js';
import { compareSeriesVolumes, type Series, type SeriesKnownVolume } from '../shared/series.js';
import type { BookShelf, Shelf } from '../shared/shelves.js';
import type { AppDatabase } from './db/client.js';
import {
  bookShelves,
  books,
  dismissedRecommendations,
  notes,
  series,
  seriesKnownVolumes,
  shelves,
} from './db/schema/index.js';
import { serializeBook } from './routes/books.js';
import { serializeNote } from './routes/notes.js';
import { serializeDismissedRecommendation } from './routes/recommendations.js';
import { serializeBookShelf, serializeShelf } from './routes/shelves.js';
import { serializeSeries, serializeSeriesKnownVolume } from './series/repository.js';

export interface LibraryDomainSnapshot {
  books: Book[];
  notes: Note[];
  shelves: Shelf[];
  bookShelves: BookShelf[];
  series: Series[];
  seriesKnownVolumes: SeriesKnownVolume[];
  dismissedRecommendations: DismissedRecommendation[];
}

export async function loadLibraryDomainSnapshot(
  db: AppDatabase,
): Promise<LibraryDomainSnapshot> {
  const [
    bookRows,
    noteRows,
    shelfRows,
    bookShelfRows,
    seriesRows,
    knownVolumeRows,
    dismissedRows,
  ] = await Promise.all([
    db.select().from(books).orderBy(desc(books.createdAt)),
    db.select().from(notes).orderBy(desc(notes.createdAt), desc(notes.id)),
    db.select().from(shelves).orderBy(asc(shelves.normalizedName)),
    db.select().from(bookShelves).orderBy(desc(bookShelves.addedAt)),
    db.select().from(series).orderBy(asc(series.normalizedName)),
    db.select().from(seriesKnownVolumes).orderBy(asc(seriesKnownVolumes.title)),
    db
      .select()
      .from(dismissedRecommendations)
      .orderBy(desc(dismissedRecommendations.dismissedAt)),
  ]);

  return {
    books: bookRows.map(serializeBook),
    notes: noteRows.map(serializeNote),
    shelves: shelfRows.map(serializeShelf),
    bookShelves: bookShelfRows.map(serializeBookShelf),
    series: seriesRows.map(serializeSeries),
    seriesKnownVolumes: knownVolumeRows
      .map(serializeSeriesKnownVolume)
      .sort(compareSeriesVolumes),
    dismissedRecommendations: dismissedRows.map(serializeDismissedRecommendation),
  };
}
