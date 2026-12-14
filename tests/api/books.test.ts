import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import type { Book, BootstrapResponse } from '@shared/books.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

describe('API de Livros e bootstrap da Biblioteca', () => {
  const handles: TestDatabaseHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        await handle.close();
      }
    }
  });

  async function setupAuthenticated() {
    const handle = await createTestDatabase();
    handles.push(handle);
    const app = createApp({ db: handle.db, env: TEST_ENV });

    await seedUser({
      db: handle.db,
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

    const setCookie = signInRes.headers.get('set-cookie') ?? '';
    const cookie = setCookie.split(';')[0] ?? '';

    return { app, cookie };
  }

  it('cria um Livro com campos mínimos aceitando UUID gerado no cliente e o retorna em GET /api/bootstrap', async () => {
    const { app, cookie } = await setupAuthenticated();

    const unauthBootstrap = await app.request('/api/bootstrap');
    expect(unauthBootstrap.status).toBe(401);

    const invalidMissingAuthor = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ title: 'Torto Arado', authors: ['   '] }),
    });
    expect(invalidMissingAuthor.status).toBe(400);

    const invalidMissingTitle = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ title: '   ', authors: ['Itamar Vieira Junior'] }),
    });
    expect(invalidMissingTitle.status).toBe(400);

    const clientId = crypto.randomUUID();
    const createRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: clientId,
        title: '  Torto Arado  ',
        authors: [' Itamar Vieira Junior '],
      }),
    });

    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { book: Book };
    expect(created.book).toMatchObject({
      id: clientId,
      title: 'Torto Arado',
      authors: ['Itamar Vieira Junior'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'nao_iniciado',
      formats: [],
      genres: [],
      coverUrl: null,
      coverSource: 'typographic',
      isbn: null,
      language: null,
      publisher: null,
      publishedYear: null,
      totalPages: null,
      synopsis: null,
    });
    expect(Date.parse(created.book.updatedAt)).not.toBeNaN();

    const bootstrapRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    expect(bootstrapRes.status).toBe(200);
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.books).toHaveLength(1);
    expect(bootstrap.books[0]?.id).toBe(clientId);
    expect(Date.parse(bootstrap.syncedAt)).not.toBeNaN();
  });

  it('persiste cadastro completo com múltiplos Formatos, Gêneros base e livres, metadados opcionais e idempotência por UUID', async () => {
    const { app, cookie } = await setupAuthenticated();

    const clientId = crypto.randomUUID();
    const clientUpdatedAt = '2026-06-01T14:30:00.000Z';
    const payload = {
      id: clientId,
      title: 'Pachinko',
      authors: ['Min Jin Lee', 'Tradutor Exemplo', 'min jin lee'],
      ownershipStatus: 'lista_de_desejos',
      readingStatus: 'lendo',
      formats: ['fisico', 'ebook', 'audiobook', 'ebook'],
      genres: ['Ficção literária', 'Romance', 'Saga Familiar', 'romance'],
      isbn: '9788551006269',
      language: 'Português',
      publisher: 'Intrínseca',
      publishedYear: 2020,
      totalPages: 528,
      synopsis: 'Uma história atravessando gerações entre a Coreia e o Japão.',
      updatedAt: clientUpdatedAt,
    };

    const firstRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(payload),
    });

    expect(firstRes.status).toBe(201);
    const first = (await firstRes.json()) as { book: Book };
    expect(first.book).toMatchObject({
      id: clientId,
      title: 'Pachinko',
      authors: ['Min Jin Lee', 'Tradutor Exemplo'],
      ownershipStatus: 'lista_de_desejos',
      readingStatus: 'lendo',
      formats: ['fisico', 'ebook', 'audiobook'],
      genres: ['Ficção literária', 'Romance', 'Saga Familiar'],
      isbn: '9788551006269',
      language: 'Português',
      publisher: 'Intrínseca',
      publishedYear: 2020,
      totalPages: 528,
      synopsis: 'Uma história atravessando gerações entre a Coreia e o Japão.',
      updatedAt: clientUpdatedAt,
    });

    // Reenvio idempotente com o mesmo UUID não duplica
    const retryRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(payload),
    });
    expect(retryRes.status).toBe(200);

    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.books).toHaveLength(1);
  });

  it('atualiza metadados via PATCH /api/books/:id mantendo Situação de posse e Estado de leitura estritamente independentes', async () => {
    const { app, cookie } = await setupAuthenticated();

    const createRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'A Hora da Estrela',
        authors: ['Clarice Lispector'],
        ownershipStatus: 'no_acervo',
        readingStatus: 'nao_iniciado',
        updatedAt: '2026-06-01T10:00:00.000Z',
      }),
    });
    const { book: created } = (await createRes.json()) as { book: Book };

    // Alterar Estado de leitura para 'lido' nunca altera Situação de posse
    const patchReading = await app.request(`/api/books/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        readingStatus: 'lido',
        updatedAt: '2026-06-01T11:00:00.000Z',
      }),
    });
    expect(patchReading.status).toBe(200);
    const afterReading = (await patchReading.json()) as { book: Book };
    expect(afterReading.book.readingStatus).toBe('lido');
    expect(afterReading.book.ownershipStatus).toBe('no_acervo');
    expect(afterReading.book.updatedAt).toBe('2026-06-01T11:00:00.000Z');

    // Alterar Situação de posse para 'nao_possuo' nunca altera Estado de leitura
    const patchOwnership = await app.request(`/api/books/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        ownershipStatus: 'nao_possuo',
        updatedAt: '2026-06-01T12:00:00.000Z',
      }),
    });
    expect(patchOwnership.status).toBe(200);
    const afterOwnership = (await patchOwnership.json()) as { book: Book };
    expect(afterOwnership.book.ownershipStatus).toBe('nao_possuo');
    expect(afterOwnership.book.readingStatus).toBe('lido');

    // Edição de metadados na aba Detalhes
    const patchMeta = await app.request(`/api/books/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'A Hora da Estrela (Edição Comemorativa)',
        authors: ['Clarice Lispector'],
        formats: ['fisico', 'ebook'],
        genres: ['Clássico', 'Ficção literária', 'Literatura Brasileira'],
        publisher: 'Rocco',
        publishedYear: 1977,
        totalPages: 88,
        isbn: '9788532530554',
        language: 'Português',
        synopsis: 'A história de Macabéa narrada por Rodrigo S. M.',
      }),
    });
    expect(patchMeta.status).toBe(200);
    const afterMeta = (await patchMeta.json()) as { book: Book };
    expect(afterMeta.book).toMatchObject({
      title: 'A Hora da Estrela (Edição Comemorativa)',
      formats: ['fisico', 'ebook'],
      genres: ['Clássico', 'Ficção literária', 'Literatura Brasileira'],
      publisher: 'Rocco',
      publishedYear: 1977,
      totalPages: 88,
      isbn: '9788532530554',
      language: 'Português',
      synopsis: 'A história de Macabéa narrada por Rodrigo S. M.',
      ownershipStatus: 'nao_possuo',
      readingStatus: 'lido',
    });
    expect(Date.parse(afterMeta.book.updatedAt)).toBeGreaterThan(
      Date.parse('2026-06-01T12:00:00.000Z'),
    );

    // Last-write-wins: mutação com updatedAt mais antigo não sobrescreve o estado mais novo
    const stalePatch = await app.request(`/api/books/${created.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Título Antigo Descartado',
        updatedAt: '2026-06-01T09:00:00.000Z',
      }),
    });
    expect(stalePatch.status).toBe(200);
    const afterStale = (await stalePatch.json()) as { book: Book };
    expect(afterStale.book.title).toBe('A Hora da Estrela (Edição Comemorativa)');
  });

  it('exclui um Livro via DELETE /api/books/:id e trata IDs inválidos ou inexistentes', async () => {
    const { app, cookie } = await setupAuthenticated();

    const badIdRes = await app.request('/api/books/nao-e-uuid', {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(badIdRes.status).toBe(400);

    const missingIdRes = await app.request(`/api/books/${crypto.randomUUID()}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(missingIdRes.status).toBe(404);

    const createRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Quarto de Despejo',
        authors: ['Carolina Maria de Jesus'],
      }),
    });
    const { book } = (await createRes.json()) as { book: Book };

    const deleteRes = await app.request(`/api/books/${book.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteRes.status).toBe(200);
    const deleted = (await deleteRes.json()) as { deletedId: string };
    expect(deleted.deletedId).toBe(book.id);

    const deleteAgain = await app.request(`/api/books/${book.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteAgain.status).toBe(404);

    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.books).toHaveLength(0);
  });
});
