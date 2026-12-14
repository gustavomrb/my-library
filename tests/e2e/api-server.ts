import { PGlite } from '@electric-sql/pglite';
import { serve } from '@hono/node-server';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { createApp } from '../../src/server/app.js';
import { seedUser } from '../../src/server/cli/seed-user.js';
import type { AppDatabase } from '../../src/server/db/client.js';
import { MIGRATIONS_FOLDER } from '../../src/server/db/migrate.js';
import * as schema from '../../src/server/db/schema/index.js';

export const E2E_USER = {
  email: 'leitora@exemplo.com',
  password: 'SenhaInicial123!',
  name: 'Clara',
};

const apiPort = Number(process.env.E2E_API_PORT || 4101);
const webUrl = process.env.E2E_WEB_URL || 'http://127.0.0.1:4173';

const env = {
  allowedEmail: E2E_USER.email,
  authSecret: 'e2e-test-secret-with-more-than-32-characters-1234',
  authUrl: webUrl,
  trustedOrigins: [webUrl, `http://127.0.0.1:${apiPort}`],
};

let currentClient: PGlite | null = null;
let currentApp: ReturnType<typeof createApp> | null = null;

async function resetState() {
  if (currentClient) {
    await currentClient.close();
  }
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

  const appDb = db as unknown as AppDatabase;
  await seedUser({
    db: appDb,
    env,
    email: E2E_USER.email,
    password: E2E_USER.password,
    name: E2E_USER.name,
  });

  currentClient = client;
  currentApp = createApp({ db: appDb, env });
}

await resetState();

serve(
  {
    port: apiPort,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const url = new URL(request.url);
      if (url.pathname === '/__test/health') {
        return new Response('ok', { status: 200 });
      }
      if (url.pathname === '/__test/reset' && request.method === 'POST') {
        await resetState();
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (!currentApp) {
        return new Response('Not ready', { status: 503 });
      }
      return currentApp.fetch(request);
    },
  },
  (info) => {
    console.log(`E2E API server rodando em http://127.0.0.1:${info.port}`);
  },
);
