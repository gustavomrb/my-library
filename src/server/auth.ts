import { APIError, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { AppDatabase } from './db/client.js';
import * as schema from './db/schema/index.js';

export const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 90; // 90 dias
export const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24; // renovação deslizante diária

export interface AuthEnv {
  allowedEmail: string;
  authSecret: string;
  authUrl: string;
  trustedOrigins?: string[];
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createAuth(db: AppDatabase, env: AuthEnv) {
  const allowedEmail = normalizeEmail(env.allowedEmail);
  if (!allowedEmail) {
    throw new Error('ALLOWED_EMAIL deve estar configurado no servidor.');
  }

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema,
    }),
    secret: env.authSecret,
    baseURL: env.authUrl,
    trustedOrigins: env.trustedOrigins ?? [env.authUrl],
    emailAndPassword: {
      enabled: true,
    },
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    advanced: {
      useSecureCookies: env.authUrl.startsWith('https://'),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (normalizeEmail(user.email) !== allowedEmail) {
              throw new APIError('FORBIDDEN', {
                message: 'Cadastro não autorizado para este e-mail.',
              });
            }
          },
        },
      },
    },
  });
}

export type AppAuth = ReturnType<typeof createAuth>;
