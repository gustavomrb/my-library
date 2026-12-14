import 'dotenv/config';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createDatabase } from './db/client.js';
import { readServerEnv } from './env.js';

const env = readServerEnv();
const { db } = createDatabase(env.databaseUrl);
const app = createApp({ db, env });
const port = Number(process.env.API_PORT || 3001);

serve(
  {
    fetch: app.fetch,
    port,
    hostname: '127.0.0.1',
  },
  (info) => {
    console.log(`API rodando em http://127.0.0.1:${info.port}`);
  },
);
