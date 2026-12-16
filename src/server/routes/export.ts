import { Hono } from 'hono';
import {
  LIBRARY_EXPORT_SCHEMA_VERSION,
  type LibraryExportPayload,
} from '../../shared/export.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import { loadLibraryDomainSnapshot } from '../library-snapshot.js';

export function createExportRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.get('/', async (c) => {
    const snapshot = await loadLibraryDomainSnapshot(db);
    const exportedAt = new Date().toISOString();
    const datePart = exportedAt.slice(0, 10);
    const payload: LibraryExportPayload = {
      schemaVersion: LIBRARY_EXPORT_SCHEMA_VERSION,
      exportedAt,
      ...snapshot,
    };

    c.header('Content-Type', 'application/json; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="biblioteca-pessoal-${datePart}.json"`);
    c.header('Cache-Control', 'no-store');
    return c.body(JSON.stringify(payload, null, 2), 200);
  });

  return routes;
}
