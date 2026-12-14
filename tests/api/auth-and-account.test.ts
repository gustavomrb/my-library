import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { resetPassword } from '@server/cli/reset-password.js';
import { seedUser } from '@server/cli/seed-user.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

describe('API de autenticação privada e configurações de conta', () => {
  const handles: TestDatabaseHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        await handle.close();
      }
    }
  });

  async function setup() {
    const handle = await createTestDatabase();
    handles.push(handle);
    const app = createApp({
      db: handle.db,
      env: TEST_ENV,
    });
    return { db: handle.db, app };
  }

  it('rejeita chamadas a rotas /api/* protegidas sem sessão válida com 401', async () => {
    const { app } = await setup();

    const profileRes = await app.request('/api/account/profile');
    expect(profileRes.status).toBe(401);

    const patchRes = await app.request('/api/account/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ana' }),
    });
    expect(patchRes.status).toBe(401);

    const otherRes = await app.request('/api/qualquer-rota');
    expect(otherRes.status).toBe(401);
  });

  it('bloqueia tentativa de cadastro para qualquer e-mail diferente de ALLOWED_EMAIL', async () => {
    const { app } = await setup();

    const signUpRes = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: 'intruso@exemplo.com',
        password: 'SenhaSegura123!',
        name: 'Intruso',
      }),
    });

    expect(signUpRes.status).toBeGreaterThanOrEqual(400);
    expect(signUpRes.status).toBeLessThan(500);

    // Garante que nenhuma conta foi criada para o e-mail rejeitado
    const signInRes = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: 'intruso@exemplo.com',
        password: 'SenhaSegura123!',
      }),
    });
    expect(signInRes.status).toBe(401);
  });

  it('provisiona a conta única via seedUser de forma idempotente respeitando ALLOWED_EMAIL', async () => {
    const { db, app } = await setup();

    await expect(
      seedUser({
        db,
        env: TEST_ENV,
        email: 'outro@exemplo.com',
        password: 'SenhaSegura123!',
        name: 'Outro',
      }),
    ).rejects.toThrow(/ALLOWED_EMAIL/i);

    const first = await seedUser({
      db,
      env: TEST_ENV,
      email: 'LEITORA@EXEMPLO.COM',
      password: 'SenhaInicial123!',
      name: 'Clara',
    });
    expect(first.status).toBe('created');
    expect(first.email).toBe('leitora@exemplo.com');

    // Segunda execução deve ser idempotente e não falhar nem duplicar
    const second = await seedUser({
      db,
      env: TEST_ENV,
      email: 'leitora@exemplo.com',
      password: 'OutraSenhaNaoAplicada123!',
      name: 'Outro Nome',
    });
    expect(second.status).toBe('already_exists');

    // Login funciona com a senha original e retorna cookie HttpOnly de 90 dias
    const signInRes = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: 'leitora@exemplo.com',
        password: 'SenhaInicial123!',
      }),
    });
    expect(signInRes.status).toBe(200);

    const setCookie = signInRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Max-Age=7776000');
  });

  it('redefine a senha via resetPassword sem SMTP e invalida sessões anteriores', async () => {
    const { db, app } = await setup();

    await seedUser({
      db,
      env: TEST_ENV,
      password: 'SenhaAntiga123!',
      name: 'Clara',
    });

    const initialLogin = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: TEST_ENV.allowedEmail,
        password: 'SenhaAntiga123!',
      }),
    });
    expect(initialLogin.status).toBe(200);
    const oldCookie = (initialLogin.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const resetResult = await resetPassword({
      db,
      env: TEST_ENV,
      newPassword: 'SenhaNovaSuperSegura456!',
    });
    expect(resetResult.email).toBe(TEST_ENV.allowedEmail);

    // Sessão antiga foi revogada
    const sessionCheck = await app.request('/api/account/profile', {
      headers: { cookie: oldCookie },
    });
    expect(sessionCheck.status).toBe(401);

    // Senha antiga não entra mais
    const oldLogin = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: TEST_ENV.allowedEmail,
        password: 'SenhaAntiga123!',
      }),
    });
    expect(oldLogin.status).toBe(401);

    // Nova senha funciona
    const newLogin = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: TEST_ENV.allowedEmail,
        password: 'SenhaNovaSuperSegura456!',
      }),
    });
    expect(newLogin.status).toBe(200);
  });

  it('atualiza o nome da leitora via PATCH /api/account/profile e valida entrada', async () => {
    const { db, app } = await setup();

    await seedUser({
      db,
      env: TEST_ENV,
      password: 'SenhaSegura123!',
      name: 'Clara',
    });

    const signInRes = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: TEST_ENV.allowedEmail,
        password: 'SenhaSegura123!',
      }),
    });
    const cookie = (signInRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const invalidRes = await app.request('/api/account/profile', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie,
      },
      body: JSON.stringify({ name: '   ' }),
    });
    expect(invalidRes.status).toBe(400);

    const patchRes = await app.request('/api/account/profile', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie,
      },
      body: JSON.stringify({ name: '  Mariana  ' }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { user: { name: string; email: string } };
    expect(patched.user.name).toBe('Mariana');
    expect(patched.user.email).toBe(TEST_ENV.allowedEmail);

    const getRes = await app.request('/api/account/profile', {
      headers: { cookie },
    });
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as { user: { name: string; email: string } };
    expect(fetched.user.name).toBe('Mariana');
  });

  it('permite trocar a senha autenticada e encerrar a sessão via logout', async () => {
    const { db, app } = await setup();

    await seedUser({
      db,
      env: TEST_ENV,
      password: 'SenhaInicial123!',
      name: 'Clara',
    });

    const signInRes = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: TEST_ENV.allowedEmail,
        password: 'SenhaInicial123!',
      }),
    });
    const cookie = (signInRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    // Troca de senha
    const changeRes = await app.request('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
        cookie,
      },
      body: JSON.stringify({
        currentPassword: 'SenhaInicial123!',
        newPassword: 'SenhaTrocada789!',
        revokeOtherSessions: false,
      }),
    });
    expect(changeRes.status).toBe(200);

    // Logout invalida a sessão atual
    const signOutRes = await app.request('/api/auth/sign-out', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
        cookie,
      },
      body: JSON.stringify({}),
    });
    expect(signOutRes.status).toBe(200);

    const afterLogout = await app.request('/api/account/profile', {
      headers: { cookie },
    });
    expect(afterLogout.status).toBe(401);

    // Login com senha nova funciona e antiga falha
    const oldLogin = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: TEST_ENV.allowedEmail,
        password: 'SenhaInicial123!',
      }),
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await app.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: TEST_ENV.authUrl,
      },
      body: JSON.stringify({
        email: TEST_ENV.allowedEmail,
        password: 'SenhaTrocada789!',
      }),
    });
    expect(newLogin.status).toBe(200);
  });
});
