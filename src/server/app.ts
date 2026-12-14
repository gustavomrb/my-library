import { Hono } from 'hono';
import { createAuth, type AppAuth, type AuthEnv } from './auth.js';
import type { AppDatabase } from './db/client.js';
import { createAccountRoutes } from './routes/account.js';

export interface AppAdapters {
  // Fronteira única de adaptadores externos (estendida nos próximos marcos:
  // llmProvider, bookMetadataClient, coverStorage)
}

export interface CreateAppOptions {
  db: AppDatabase;
  env: AuthEnv;
  auth?: AppAuth;
  adapters?: AppAdapters;
}

export interface AppVariables {
  user: NonNullable<Awaited<ReturnType<AppAuth['api']['getSession']>>>['user'];
  session: NonNullable<Awaited<ReturnType<AppAuth['api']['getSession']>>>['session'];
}

export function createApp(options: CreateAppOptions) {
  const auth = options.auth ?? createAuth(options.db, options.env);
  const app = new Hono<{ Variables: AppVariables }>();

  app.on(['POST', 'GET'], '/api/auth/*', (c) => {
    return auth.handler(c.req.raw);
  });

  app.use('/api/*', async (c, next) => {
    if (c.req.path.startsWith('/api/auth/')) {
      return next();
    }

    const sessionData = await auth.api.getSession({
      headers: c.req.raw.headers,
    });

    if (!sessionData) {
      return c.json({ error: 'Não autenticado.' }, 401);
    }

    c.set('user', sessionData.user);
    c.set('session', sessionData.session);
    return next();
  });

  app.route('/api/account', createAccountRoutes(options.db));

  return app;
}
