import { asc, desc } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  LIBRARY_EXPORT_SCHEMA_VERSION,
  type LibraryExportPayload,
} from '../../shared/export.js';
import { compareSeriesVolumes } from '../../shared/series.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import {
  bookShelves,
  books,
  dismissedRecommendations,
  notes,
  series,
  seriesKnownVolumes,
  shelves,
} from '../db/schema/index.js';
import { serializeSeries, serializeSeriesKnownVolume } from '../series/repository.js';
import { serializeBook } from './books.js';
import { serializeNote } from './notes.js';
import { serializeDismissedRecommendation } from './recommendations.js';
import { serializeBookShelf, serializeShelf } from './shelves.js';

export function createExportRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.get('/', async (c) => {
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

    const exportedAt = new Date().toISOString();
    const datePart = exportedAt.slice(0, 10);
    const payload: LibraryExportPayload = {
      schemaVersion: LIBRARY_EXPORT_SCHEMA_VERSION,
      exportedAt,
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

    c.header('Content-Type', 'application/json; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="biblioteca-pessoal-${datePart}.json"`);
    c.header('Cache-Control', 'no-store');
    return c.body(JSON.stringify(payload, null, 2), 200);
  });

  return routes;
}
