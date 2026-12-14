import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { migrate as migrateNeon } from 'drizzle-orm/neon-http/migrator';
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres';
import { migrate as migrateNodePg } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { isNeonUrl } from './client.js';
import * as schema from './schema/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_FOLDER = path.resolve(__dirname, '../../../drizzle');

export async function runMigrations(databaseUrl: string): Promise<void> {
  if (isNeonUrl(databaseUrl)) {
    const sql = neon(databaseUrl);
    const db = drizzleNeon(sql, { schema });
    await migrateNeon(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return;
  }

  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    const db = drizzleNodePg(pool, { schema });
    await migrateNodePg(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL não definida.');
    process.exit(1);
  }
  runMigrations(databaseUrl)
    .then(() => {
      console.log('Migrações aplicadas com sucesso.');
    })
    .catch((err) => {
      console.error('Erro ao aplicar migrações:', err);
      process.exit(1);
    });
}
