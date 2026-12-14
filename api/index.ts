import { handle } from 'hono/vercel';
import { createApp } from '../src/server/app.js';
import { createDatabase } from '../src/server/db/client.js';
import { readServerEnv } from '../src/server/env.js';

let cachedHandler: ReturnType<typeof handle> | null = null;

function getHandler() {
  if (!cachedHandler) {
    const env = readServerEnv();
    const { db } = createDatabase(env.databaseUrl);
    const app = createApp({ db, env });
    cachedHandler = handle(app);
  }
  return cachedHandler;
}

export const GET = (req: Request) => getHandler()(req);
export const POST = (req: Request) => getHandler()(req);
export const PATCH = (req: Request) => getHandler()(req);
export const PUT = (req: Request) => getHandler()(req);
export const DELETE = (req: Request) => getHandler()(req);
export const OPTIONS = (req: Request) => getHandler()(req);
