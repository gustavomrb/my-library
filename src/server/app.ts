import { Hono } from 'hono';
import { createAuth, type AppAuth, type AuthEnv } from './auth.js';
import type { CoverStorage } from './covers/types.js';
import { createVercelBlobCoverStorage } from './covers/vercel-blob-storage.js';
import type { AppDatabase } from './db/client.js';
import { createGeminiLlmProvider } from './llm/gemini-provider.js';
import type { LlmProvider } from './llm/types.js';
import { createHttpBookMetadataClient } from './metadata/http-client.js';
import type { BookMetadataClient } from './metadata/types.js';
import { createAccountRoutes } from './routes/account.js';
import { createBookRoutes, createBootstrapRoutes } from './routes/books.js';
import { createCoverRoutes } from './routes/covers.js';
import { createExportRoutes } from './routes/export.js';
import { createNoteRoutes } from './routes/notes.js';
import { createRecommendationRoutes } from './routes/recommendations.js';
import { createSeriesRoutes } from './routes/series.js';
import { createShelfRoutes } from './routes/shelves.js';

export interface CreateAppOptions {
  db: AppDatabase;
  env: AuthEnv & {
    hardcoverApiToken?: string;
    googleBooksApiKey?: string;
    blobReadWriteToken?: string;
    geminiApiKey?: string;
    geminiModel?: string;
  };
  auth?: AppAuth;
  bookMetadataClient?: BookMetadataClient;
  coverStorage?: CoverStorage;
  llmProvider?: LlmProvider;
}

export interface AppVariables {
  user: NonNullable<Awaited<ReturnType<AppAuth['api']['getSession']>>>['user'];
  session: NonNullable<Awaited<ReturnType<AppAuth['api']['getSession']>>>['session'];
}

export function createApp(options: CreateAppOptions) {
  const auth = options.auth ?? createAuth(options.db, options.env);
  const bookMetadataClient =
    options.bookMetadataClient ??
    createHttpBookMetadataClient({
      hardcoverApiToken: options.env.hardcoverApiToken,
      googleBooksApiKey: options.env.googleBooksApiKey,
    });
  const coverStorage =
    options.coverStorage ??
    createVercelBlobCoverStorage({ token: options.env.blobReadWriteToken });
  const llmProvider =
    options.llmProvider ??
    createGeminiLlmProvider({
      apiKey: options.env.geminiApiKey,
      model: options.env.geminiModel,
    });
  const app = new Hono<{ Variables: AppVariables }>();

  app.all('/api/auth/*', (c) => {
    return auth.handler(c.req.raw);
  });

  app.use('/api/*', async (c, next) => {
    if (c.req.path.startsWith('/api/auth/')) {
      return next();
    }

    const { response: sessionData, headers } = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });

    if (!sessionData) {
      return c.json({ error: 'Não autenticado.' }, 401);
    }

    c.set('user', sessionData.user);
    c.set('session', sessionData.session);
    await next();

    // Repassa cookies renovados pelo Better Auth (renovação deslizante de 90 dias)
    const setCookies = headers.getSetCookie?.() ?? [];
    for (const cookie of setCookies) {
      c.header('Set-Cookie', cookie, { append: true });
    }
  });

  app.route('/api/account', createAccountRoutes(options.db));
  app.route('/api/bootstrap', createBootstrapRoutes(options.db));
  app.route(
    '/api/books',
    createBookRoutes(options.db, {
      metadataClient: bookMetadataClient,
      coverStorage,
    }),
  );
  app.route('/api/covers', createCoverRoutes(options.db, { coverStorage }));
  app.route('/api/export', createExportRoutes(options.db));
  app.route('/api/notes', createNoteRoutes(options.db));
  app.route(
    '/api/recommendations',
    createRecommendationRoutes(options.db, {
      llmProvider,
      metadataClient: bookMetadataClient,
    }),
  );
  app.route(
    '/api/series',
    createSeriesRoutes(options.db, {
      llmProvider,
      metadataClient: bookMetadataClient,
    }),
  );
  app.route('/api/shelves', createShelfRoutes(options.db));

  return app;
}
