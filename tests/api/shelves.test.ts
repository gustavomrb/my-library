import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import type { Book, BootstrapResponse } from '@shared/books.js';
import type { DeleteShelfResponse, Shelf, ShelfBooksResponse } from '@shared/shelves.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

describe('API de Prateleiras e vínculos com Livros', () => {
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

  it('inicia sem Prateleiras pré-criadas, cria Prateleira com UUID do cliente e impõe unicidade normalizada', async () => {
    const { app, cookie } = await setupAuthenticated();

    const unauthRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Clássicos' }),
    });
    expect(unauthRes.status).toBe(401);

    const initialBootstrapRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    expect(initialBootstrapRes.status).toBe(200);
    const initialBootstrap = (await initialBootstrapRes.json()) as BootstrapResponse;
    expect(initialBootstrap.shelves).toEqual([]);
    expect(initialBootstrap.bookShelves).toEqual([]);

    const emptyNameRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: '   ' }),
    });
    expect(emptyNameRes.status).toBe(400);

    const clientId = crypto.randomUUID();
    const createRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: clientId,
        name: '  Clássicos de Verão  ',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { shelf: Shelf };
    expect(created.shelf).toMatchObject({
      id: clientId,
      name: 'Clássicos de Verão',
      normalizedName: 'classicos de verao',
    });

    // Reenvio idempotente com mesmo UUID retorna 200 sem duplicar
    const retryRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: clientId,
        name: 'Clássicos de Verão',
      }),
    });
    expect(retryRes.status).toBe(200);
    const retried = (await retryRes.json()) as { shelf: Shelf };
    expect(retried.shelf.id).toBe(clientId);

    // Duplicidade por nome normalizado (insensível a maiúsculas, acentos e espaços extras) retorna 409
    const duplicateRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        name: 'CLASSICOS   DE VERAO',
      }),
    });
    expect(duplicateRes.status).toBe(409);

    const bootstrapRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.shelves).toHaveLength(1);
    expect(bootstrap.shelves[0]?.id).toBe(clientId);
  });

  it('renomeia Prateleira preservando unicidade normalizada e exclui Prateleira sem remover os Livros da Biblioteca', async () => {
    const { app, cookie } = await setupAuthenticated();

    const s1Res = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'Ficcao',
        updatedAt: '2026-06-01T10:00:00.000Z',
      }),
    });
    const { shelf: shelf1 } = (await s1Res.json()) as { shelf: Shelf };

    const s2Res = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'Leituras de Inverno',
        updatedAt: '2026-06-01T10:00:00.000Z',
      }),
    });
    const { shelf: shelf2 } = (await s2Res.json()) as { shelf: Shelf };

    // Renomear alterando apenas acentos/maiúsculas da mesma Prateleira deve funcionar
    const accentFixRes = await app.request(`/api/shelves/${shelf1.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'Ficção',
        updatedAt: '2026-06-01T11:00:00.000Z',
      }),
    });
    expect(accentFixRes.status).toBe(200);
    const afterAccentFix = (await accentFixRes.json()) as { shelf: Shelf };
    expect(afterAccentFix.shelf).toMatchObject({
      id: shelf1.id,
      name: 'Ficção',
      normalizedName: 'ficcao',
      updatedAt: '2026-06-01T11:00:00.000Z',
    });

    // Conflito com outra Prateleira (sem acento/maiúsculas) retorna 409
    const conflictRes = await app.request(`/api/shelves/${shelf2.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'FICÇÃO',
        updatedAt: '2026-06-01T12:00:00.000Z',
      }),
    });
    expect(conflictRes.status).toBe(409);

    // Last-write-wins: atualização mais antiga não sobrescreve
    const staleRes = await app.request(`/api/shelves/${shelf1.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'Nome Antigo',
        updatedAt: '2026-06-01T09:00:00.000Z',
      }),
    });
    expect(staleRes.status).toBe(200);
    const afterStale = (await staleRes.json()) as { shelf: Shelf };
    expect(afterStale.shelf.name).toBe('Ficção');

    // ID inválido / inexistente
    const badPatch = await app.request('/api/shelves/invalido', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Outra' }),
    });
    expect(badPatch.status).toBe(400);

    const missingPatch = await app.request(`/api/shelves/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Outra' }),
    });
    expect(missingPatch.status).toBe(404);

    // Cria um Livro e vincula à Prateleira antes de excluí-la
    const bookRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        shelfIds: [shelf1.id],
      }),
    });
    expect(bookRes.status).toBe(201);
    const { book } = (await bookRes.json()) as { book: Book };

    // Exclui a Prateleira
    const deleteRes = await app.request(`/api/shelves/${shelf1.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteRes.status).toBe(200);
    const deleted = (await deleteRes.json()) as DeleteShelfResponse;
    expect(deleted.deletedId).toBe(shelf1.id);

    // Segunda exclusão retorna 404
    const deleteAgain = await app.request(`/api/shelves/${shelf1.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteAgain.status).toBe(404);

    // O Livro continua intacto na Biblioteca e os vínculos da Prateleira excluída foram limpos
    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.books.map((b) => b.id)).toContain(book.id);
    expect(bootstrap.shelves.map((s) => s.id)).toEqual([shelf2.id]);
    expect(bootstrap.bookShelves).toEqual([]);
  });

  it('gere múltiplos Livros em lote via PUT /api/shelves/:id/books, vincula múltiplas Prateleiras em PATCH /api/books/:id e limpa vínculos em cascata ao excluir Livro', async () => {
    const { app, cookie } = await setupAuthenticated();

    async function createBookHelper(title: string, author: string) {
      const res = await app.request('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ title, authors: [author] }),
      });
      expect(res.status).toBe(201);
      return ((await res.json()) as { book: Book }).book;
    }

    async function createShelfHelper(name: string) {
      const res = await app.request('/api/shelves', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ name }),
      });
      expect(res.status).toBe(201);
      return ((await res.json()) as { shelf: Shelf }).shelf;
    }

    const [bookA, bookB, bookC] = await Promise.all([
      createBookHelper('Torto Arado', 'Itamar Vieira Junior'),
      createBookHelper('Pachinko', 'Min Jin Lee'),
      createBookHelper('A Hora da Estrela', 'Clarice Lispector'),
    ]);
    const [shelf1, shelf2] = await Promise.all([
      createShelfHelper('Favoritas do Ano'),
      createShelfHelper('Literatura Brasileira'),
    ]);

    // Prateleira inexistente -> 404
    const missingShelfRes = await app.request(`/api/shelves/${crypto.randomUUID()}/books`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ bookIds: [bookA.id] }),
    });
    expect(missingShelfRes.status).toBe(404);

    // Livro inexistente -> 400
    const missingBookRes = await app.request(`/api/shelves/${shelf1.id}/books`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ bookIds: [bookA.id, crypto.randomUUID()] }),
    });
    expect(missingBookRes.status).toBe(400);

    // Adiciona bookA e bookB em lote na shelf1 (deduplicando IDs repetidos)
    const batchAddRes = await app.request(`/api/shelves/${shelf1.id}/books`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ bookIds: [bookA.id, bookB.id, bookA.id] }),
    });
    expect(batchAddRes.status).toBe(200);
    const afterBatchAdd = (await batchAddRes.json()) as ShelfBooksResponse;
    expect(afterBatchAdd.shelfId).toBe(shelf1.id);
    expect(afterBatchAdd.bookShelves.map((item) => item.bookId).sort()).toEqual(
      [bookA.id, bookB.id].sort(),
    );

    // Em uma única chamada, remove bookB e adiciona bookC na shelf1
    const futureUpdatedAt = new Date(Date.now() + 60_000).toISOString();
    const staleUpdatedAt = new Date(Date.now() - 60_000).toISOString();
    const batchSwapRes = await app.request(`/api/shelves/${shelf1.id}/books`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        bookIds: [bookA.id, bookC.id],
        updatedAt: futureUpdatedAt,
      }),
    });
    expect(batchSwapRes.status).toBe(200);
    const afterBatchSwap = (await batchSwapRes.json()) as ShelfBooksResponse;
    expect(afterBatchSwap.bookShelves.map((item) => item.bookId).sort()).toEqual(
      [bookA.id, bookC.id].sort(),
    );

    // Last-write-wins: PUT com updatedAt mais antigo não sobrescreve vínculos mais novos
    const stalePutRes = await app.request(`/api/shelves/${shelf1.id}/books`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        bookIds: [bookB.id],
        updatedAt: staleUpdatedAt,
      }),
    });
    expect(stalePutRes.status).toBe(200);
    const afterStalePut = (await stalePutRes.json()) as ShelfBooksResponse;
    expect(afterStalePut.bookShelves.map((item) => item.bookId).sort()).toEqual(
      [bookA.id, bookC.id].sort(),
    );

    // Reenvio idempotente de POST /api/books continua retornando 200 mesmo se a Prateleira citada não existir mais
    const tempShelf = await createShelfHelper('Temporária');
    const idempotentBookId = crypto.randomUUID();
    const createWithShelfRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: idempotentBookId,
        title: 'Grande Sertão: Veredas',
        authors: ['João Guimarães Rosa'],
        shelfIds: [tempShelf.id],
      }),
    });
    expect(createWithShelfRes.status).toBe(201);

    const delTempShelf = await app.request(`/api/shelves/${tempShelf.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(delTempShelf.status).toBe(200);

    const retryDeletedShelfBookRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: idempotentBookId,
        title: 'Grande Sertão: Veredas',
        authors: ['João Guimarães Rosa'],
        shelfIds: [tempShelf.id],
      }),
    });
    expect(retryDeletedShelfBookRes.status).toBe(200);

    // Um Livro pode pertencer a várias Prateleiras simultaneamente (via PATCH /api/books/:id)
    const invalidShelfPatch = await app.request(`/api/books/${bookA.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ shelfIds: [shelf1.id, crypto.randomUUID()] }),
    });
    expect(invalidShelfPatch.status).toBe(400);

    const multiShelfPatch = await app.request(`/api/books/${bookA.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ shelfIds: [shelf1.id, shelf2.id] }),
    });
    expect(multiShelfPatch.status).toBe(200);

    const bootstrapMidRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrapMid = (await bootstrapMidRes.json()) as BootstrapResponse;
    const bookAShelves = bootstrapMid.bookShelves
      .filter((link) => link.bookId === bookA.id)
      .map((link) => link.shelfId)
      .sort();
    expect(bookAShelves).toEqual([shelf1.id, shelf2.id].sort());

    // Excluir o Livro limpa automaticamente todos os seus vínculos em book_shelves
    const deleteBookRes = await app.request(`/api/books/${bookA.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteBookRes.status).toBe(200);

    const bootstrapEndRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrapEnd = (await bootstrapEndRes.json()) as BootstrapResponse;
    expect(bootstrapEnd.bookShelves.some((link) => link.bookId === bookA.id)).toBe(false);
    // bookC continua vinculado à shelf1 e ambas Prateleiras continuam existindo
    expect(bootstrapEnd.bookShelves).toHaveLength(1);
    expect(bootstrapEnd.bookShelves[0]).toMatchObject({
      bookId: bookC.id,
      shelfId: shelf1.id,
    });
    expect(bootstrapEnd.shelves).toHaveLength(2);
  });
});
