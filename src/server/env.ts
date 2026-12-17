import type { AuthEnv } from './auth.js';

export interface ServerEnv extends AuthEnv {
  databaseUrl: string;
  hardcoverApiToken?: string;
  googleBooksApiKey?: string;
  blobReadWriteToken?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}

export function readServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const databaseUrl = source.DATABASE_URL?.trim() ?? '';
  const allowedEmail = source.ALLOWED_EMAIL?.trim() ?? '';
  const authSecret = source.BETTER_AUTH_SECRET?.trim() ?? '';
  const authUrl = source.BETTER_AUTH_URL?.trim() || 'http://localhost:5173';
  const hardcoverApiToken = source.HARDCOVER_API_TOKEN?.trim() || undefined;
  const googleBooksApiKey = source.GOOGLE_BOOKS_API_KEY?.trim() || undefined;
  const blobReadWriteToken = source.BLOB_READ_WRITE_TOKEN?.trim() || undefined;
  const geminiApiKey = source.GEMINI_API_KEY?.trim() || undefined;
  const geminiModel = source.GEMINI_MODEL?.trim() || undefined;

  if (!databaseUrl) {
    throw new Error('Variável de ambiente DATABASE_URL não definida.');
  }
  if (!allowedEmail) {
    throw new Error('Variável de ambiente ALLOWED_EMAIL não definida.');
  }
  if (!authSecret || authSecret.length < 32) {
    throw new Error('Variável de ambiente BETTER_AUTH_SECRET deve ter pelo menos 32 caracteres.');
  }

  const trustedOrigins = new Set<string>([authUrl]);
  if (source.VERCEL_URL) {
    trustedOrigins.add(`https://${source.VERCEL_URL}`);
  }

  return {
    databaseUrl,
    allowedEmail,
    authSecret,
    authUrl,
    trustedOrigins: [...trustedOrigins],
    hardcoverApiToken,
    googleBooksApiKey,
    blobReadWriteToken,
    geminiApiKey,
    geminiModel,
  };
}
