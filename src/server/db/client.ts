import { Pool } from '@neondatabase/serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema/index.js';

export type AppSchema = typeof schema;
export type AppDatabase = PgDatabase<PgQueryResultHKT, AppSchema>;

export interface DatabaseHandle {
  db: AppDatabase;
  close: () => Promise<void>;
}

export function isNeonUrl(databaseUrl: string): boolean {
  try {
    const parsed = new URL(databaseUrl);
    return parsed.hostname.endsWith('.neon.tech') || parsed.hostname.includes('neon.tech');
  } catch {
    return false;
  }
}

export function createDatabase(databaseUrl: string): DatabaseHandle {
  if (isNeonUrl(databaseUrl)) {
    const pool = new Pool({ connectionString: databaseUrl });
    const db = drizzleNeon(pool, { schema });
    return {
      db,
      close: async () => {
        await pool.end();
      },
    };
  }

  const pool = new pg.Pool({ connectionString: databaseUrl });
  const db = drizzleNodePg(pool, { schema });
  return {
    db,
    close: async () => {
      await pool.end();
    },
  };
}
