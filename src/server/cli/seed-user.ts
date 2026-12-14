import { eq } from 'drizzle-orm';
import { createAuth, normalizeEmail, type AuthEnv } from '../auth.js';
import type { AppDatabase } from '../db/client.js';
import { user } from '../db/schema/index.js';

export interface SeedUserOptions {
  db: AppDatabase;
  env: AuthEnv;
  email?: string;
  password: string;
  name?: string;
}

export interface SeedUserResult {
  status: 'created' | 'already_exists';
  email: string;
  userId: string;
}

export async function seedUser(options: SeedUserOptions): Promise<SeedUserResult> {
  const allowedEmail = normalizeEmail(options.env.allowedEmail);
  const targetEmail = normalizeEmail(options.email ?? allowedEmail);

  if (!allowedEmail) {
    throw new Error('ALLOWED_EMAIL deve estar configurado.');
  }

  if (targetEmail !== allowedEmail) {
    throw new Error(
      `E-mail "${targetEmail}" não corresponde ao ALLOWED_EMAIL configurado ("${allowedEmail}").`,
    );
  }

  const existing = await options.db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.email, targetEmail))
    .limit(1);

  if (existing[0]) {
    return {
      status: 'already_exists',
      email: existing[0].email,
      userId: existing[0].id,
    };
  }

  if (!options.password || options.password.length < 8) {
    throw new Error('A senha deve ter pelo menos 8 caracteres.');
  }

  const name = (options.name ?? 'Leitora').trim() || 'Leitora';
  const auth = createAuth(options.db, options.env);

  const created = await auth.api.signUpEmail({
    body: {
      email: targetEmail,
      password: options.password,
      name,
    },
  });

  return {
    status: 'created',
    email: created.user.email,
    userId: created.user.id,
  };
}
