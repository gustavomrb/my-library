import { serve } from '@hono/node-server';
import { createApp } from '../../src/server/app.js';
import { seedUser } from '../../src/server/cli/seed-user.js';
import { InMemoryCoverStorage } from '../../src/server/covers/memory-storage.js';
import { createTestDatabase, type TestDatabaseHandle } from '../api/helpers/test-db.js';
import { createE2eFakeLlmProvider } from './fake-llm-provider.js';
import { createE2eFakeMetadataClient } from './fake-metadata-client.js';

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

let currentHandle: TestDatabaseHandle | null = null;
let currentApp: ReturnType<typeof createApp> | null = null;
let currentCoverStorage: InMemoryCoverStorage | null = null;

async function resetState() {
  if (currentHandle) {
    await currentHandle.close();
  }
  const handle = await createTestDatabase();
  await seedUser({
    db: handle.db,
    env,
    email: E2E_USER.email,
    password: E2E_USER.password,
    name: E2E_USER.name,
  });

  const coverStorage = new InMemoryCoverStorage({ baseUrl: '/api/__test/blobs' });
  currentHandle = handle;
  currentCoverStorage = coverStorage;
  currentApp = createApp({
    db: handle.db,
    env,
    bookMetadataClient: createE2eFakeMetadataClient(),
    coverStorage,
    llmProvider: createE2eFakeLlmProvider(),
  });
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
      if (url.pathname === '/__test/blobs' && request.method === 'GET') {
        return new Response(
          JSON.stringify({
            urls: currentCoverStorage?.listUrls() ?? [],
            deletedUrls: currentCoverStorage?.deletedUrls ?? [],
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      if (url.pathname.startsWith('/api/__test/blobs/') && request.method === 'GET') {
        const entry = currentCoverStorage?.get(url.pathname);
        if (!entry) {
          return new Response('Not found', { status: 404 });
        }
        return new Response(Buffer.from(entry.data), {
          status: 200,
          headers: { 'content-type': entry.contentType },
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
