import type { AuthEnv } from './auth.js';

export interface ServerEnv extends AuthEnv {
  databaseUrl: string;
}

export function readServerEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const databaseUrl = source.DATABASE_URL?.trim() ?? '';
  const allowedEmail = source.ALLOWED_EMAIL?.trim() ?? '';
  const authSecret = source.BETTER_AUTH_SECRET?.trim() ?? '';
  const authUrl = source.BETTER_AUTH_URL?.trim() || 'http://localhost:5173';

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
  if (source.TRUSTED_ORIGINS) {
    for (const origin of source.TRUSTED_ORIGINS.split(',')) {
      const trimmed = origin.trim();
      if (trimmed) trustedOrigins.add(trimmed);
    }
  }

  return {
    databaseUrl,
    allowedEmail,
    authSecret,
    authUrl,
    trustedOrigins: [...trustedOrigins],
  };
}
