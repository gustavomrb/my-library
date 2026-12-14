import { and, eq } from 'drizzle-orm';
import { createAuth, normalizeEmail, type AuthEnv } from '../auth.js';
import type { AppDatabase } from '../db/client.js';
import { account, session, user } from '../db/schema/index.js';

export interface ResetPasswordOptions {
  db: AppDatabase;
  env: AuthEnv;
  email?: string;
  newPassword: string;
}

export interface ResetPasswordResult {
  email: string;
  userId: string;
}

export async function resetPassword(options: ResetPasswordOptions): Promise<ResetPasswordResult> {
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

  if (!options.newPassword || options.newPassword.length < 8) {
    throw new Error('A nova senha deve ter pelo menos 8 caracteres.');
  }

  const found = await options.db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.email, targetEmail))
    .limit(1);

  const existingUser = found[0];
  if (!existingUser) {
    throw new Error(
      `Nenhuma conta encontrada para "${targetEmail}". Execute pnpm cli:seed-user primeiro.`,
    );
  }

  const auth = createAuth(options.db, options.env);
  const ctx = await auth.$context;
  const passwordHash = await ctx.password.hash(options.newPassword);
  const now = new Date();

  const updated = await options.db
    .update(account)
    .set({ password: passwordHash, updatedAt: now })
    .where(and(eq(account.userId, existingUser.id), eq(account.providerId, 'credential')))
    .returning({ id: account.id });

  if (updated.length === 0) {
    throw new Error('Conta de credenciais (e-mail/senha) não encontrada para este usuário.');
  }

  await options.db.delete(session).where(eq(session.userId, existingUser.id));

  return {
    email: existingUser.email,
    userId: existingUser.id,
  };
}
