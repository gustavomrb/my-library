import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { updateProfileSchema, type AccountProfileResponse } from '../../shared/account.js';
import type { AppVariables } from '../app.js';
import type { AppDatabase } from '../db/client.js';
import { user } from '../db/schema/index.js';

export function createAccountRoutes(db: AppDatabase) {
  const routes = new Hono<{ Variables: AppVariables }>();

  routes.get('/profile', async (c) => {
    const authUser = c.get('user');
    const rows = await db
      .select({ id: user.id, name: user.name, email: user.email })
      .from(user)
      .where(eq(user.id, authUser.id))
      .limit(1);

    const current = rows[0];
    if (!current) {
      return c.json({ error: 'Conta não encontrada.' }, 404);
    }

    const payload: AccountProfileResponse = { user: current };
    return c.json(payload);
  });

  routes.patch('/profile', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Corpo JSON inválido.' }, 400);
    }

    const parsed = updateProfileSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Dados inválidos.',
        },
        400,
      );
    }

    const authUser = c.get('user');
    const updated = await db
      .update(user)
      .set({
        name: parsed.data.name,
        updatedAt: new Date(),
      })
      .where(eq(user.id, authUser.id))
      .returning({ id: user.id, name: user.name, email: user.email });

    const current = updated[0];
    if (!current) {
      return c.json({ error: 'Conta não encontrada.' }, 404);
    }

    const payload: AccountProfileResponse = { user: current };
    return c.json(payload);
  });

  return routes;
}
