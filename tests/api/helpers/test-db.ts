import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { AppDatabase } from '../../../src/server/db/client.js';
import { MIGRATIONS_FOLDER } from '../../../src/server/db/migrate.js';
import * as schema from '../../../src/server/db/schema/index.js';

export interface TestDatabaseHandle {
  db: AppDatabase;
  close: () => Promise<void>;
}

export async function createTestDatabase(): Promise<TestDatabaseHandle> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

  return {
    db: db as unknown as AppDatabase,
    close: async () => {
      await client.close();
    },
  };
}
