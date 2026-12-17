import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import type { Book, BootstrapResponse } from '@shared/books.js';
import type { Note } from '@shared/notes.js';
import type { Shelf, ShelfBooksResponse } from '@shared/shelves.js';
import type { RenameSeriesResponse } from '@shared/series.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

describe('API de sincronização offline-first (bootstrap, idempotência e last-write-wins)', () => {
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

  it('entrega snapshot completo em GET /api/bootstrap incluindo profile e todas as entidades de domínio', async () => {
    const { app, cookie } = await setupAuthenticated();

    const shelfId = crypto.randomUUID();
    const bookId = crypto.randomUUID();
    const noteId = crypto.randomUUID();

    const shelfRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ id: shelfId, name: 'Leituras de inverno' }),
    });
    expect(shelfRes.status).toBe(201);

    const bookRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: bookId,
        title: 'O Nome do Vento',
        authors: ['Patrick Rothfuss'],
        externalRating: 4.7,
        externalRatingsCount: 5300,
        externalRatingSource: 'hardcover',
        shelfIds: [shelfId],
        seriesName: 'A Crônica do Matador do Rei',
        seriesVolume: 1,
        seriesKnownVolumes: [
          {
            title: 'O Temor do Sábio',
            volumeNumber: 2,
            externalRating: 4.6,
            externalRatingsCount: 3100,
            externalRatingSource: 'hardcover',
          },
        ],
      }),
    });
    expect(bookRes.status).toBe(201);

    const noteRes = await app.request(`/api/books/${bookId}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: noteId,
        type: 'citacao',
        content: 'Era uma noite de silêncio em três partes.',
      }),
    });
    expect(noteRes.status).toBe(201);

    const dismissRes = await app.request('/api/recommendations/dismiss', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Livro Dispensado',
        authors: ['Autor Teste'],
      }),
    });
    expect(dismissRes.status).toBe(200);

    const bootstrapRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    expect(bootstrapRes.status).toBe(200);
    const data = (await bootstrapRes.json()) as BootstrapResponse;

    expect(data.profile).toMatchObject({
      name: 'Clara',
      email: TEST_ENV.allowedEmail,
    });
    expect(typeof data.profile.id).toBe('string');
    expect(data.books).toHaveLength(1);
    expect(data.books[0]?.id).toBe(bookId);
    expect(data.books[0]?.externalRatingSource).toBe('hardcover');
    expect(data.notes).toHaveLength(1);
    expect(data.notes[0]?.id).toBe(noteId);
    expect(data.shelves).toHaveLength(1);
    expect(data.shelves[0]?.id).toBe(shelfId);
    expect(data.bookShelves).toHaveLength(1);
    expect(data.bookShelves[0]).toMatchObject({ bookId, shelfId });
    expect(data.series).toHaveLength(1);
    expect(data.series[0]?.name).toBe('A Crônica do Matador do Rei');
    expect(data.seriesKnownVolumes).toHaveLength(1);
    expect(data.seriesKnownVolumes[0]?.title).toBe('O Temor do Sábio');
    expect(data.seriesKnownVolumes[0]?.externalRatingSource).toBe('hardcover');
    expect(data.recommendationsCache).toBeNull();
    expect(data.dismissedRecommendations).toHaveLength(1);
    expect(typeof data.syncedAt).toBe('string');
  });

  it('garante idempotência por UUID gerado no cliente em POST de Livro, Anotação e Prateleira', async () => {
    const { app, cookie } = await setupAuthenticated();

    const shelfId = crypto.randomUUID();
    const firstShelf = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ id: shelfId, name: 'Clássicos' }),
    });
    expect(firstShelf.status).toBe(201);

    const replayShelf = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ id: shelfId, name: 'Clássicos' }),
    });
    expect(replayShelf.status).toBe(200);
    const replayShelfBody = (await replayShelf.json()) as { shelf: Shelf };
    expect(replayShelfBody.shelf.id).toBe(shelfId);

    const bookId = crypto.randomUUID();
    const firstBook = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: bookId,
        title: 'Dom Casmurro',
        authors: ['Machado de Assis'],
      }),
    });
    expect(firstBook.status).toBe(201);

    const replayBook = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: bookId,
        title: 'Dom Casmurro (duplicado)',
        authors: ['Machado de Assis'],
      }),
    });
    expect(replayBook.status).toBe(200);
    const replayBookBody = (await replayBook.json()) as { book: Book };
    expect(replayBookBody.book.id).toBe(bookId);
    expect(replayBookBody.book.title).toBe('Dom Casmurro');

    const noteId = crypto.randomUUID();
    const firstNote = await app.request(`/api/books/${bookId}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: noteId,
        type: 'pensamento',
        content: 'Narrador não confiável.',
      }),
    });
    expect(firstNote.status).toBe(201);

    const replayNote = await app.request(`/api/books/${bookId}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: noteId,
        type: 'pensamento',
        content: 'Texto diferente ignorado no replay.',
      }),
    });
    expect(replayNote.status).toBe(200);
    const replayNoteBody = (await replayNote.json()) as { note: Note };
    expect(replayNoteBody.note.id).toBe(noteId);
    expect(replayNoteBody.note.content).toBe('Narrador não confiável.');

    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const data = (await bootstrapRes.json()) as BootstrapResponse;
    expect(data.books).toHaveLength(1);
    expect(data.notes).toHaveLength(1);
    expect(data.shelves).toHaveLength(1);
  });

  it('aplica política last-write-wins por updatedAt em Livro, Anotação, Prateleira, vínculos e Série', async () => {
    const { app, cookie } = await setupAuthenticated();

    const t1 = '2026-05-10T10:00:00.000Z';
    const t2 = '2026-05-10T11:00:00.000Z';
    const t3 = '2026-05-10T12:00:00.000Z';

    // Livro
    const bookId = crypto.randomUUID();
    await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: bookId,
        title: 'Versão T2',
        authors: ['Autora'],
        readingStatus: 'lendo',
        progressPercent: 50,
        seriesName: 'Série Original',
        updatedAt: t2,
      }),
    });

    // PATCH mais antigo (T1 < T2) deve ser ignorado
    const staleBookPatch = await app.request(`/api/books/${bookId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Versão Antiga T1',
        progressPercent: 10,
        updatedAt: t1,
      }),
    });
    expect(staleBookPatch.status).toBe(200);
    const staleBookBody = (await staleBookPatch.json()) as { book: Book };
    expect(staleBookBody.book.title).toBe('Versão T2');
    expect(staleBookBody.book.progressPercent).toBe(50);

    // PATCH mais recente (T3 > T2) deve vencer
    const newerBookPatch = await app.request(`/api/books/${bookId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Versão Recente T3',
        progressPercent: 80,
        updatedAt: t3,
      }),
    });
    expect(newerBookPatch.status).toBe(200);
    const newerBookBody = (await newerBookPatch.json()) as { book: Book };
    expect(newerBookBody.book.title).toBe('Versão Recente T3');
    expect(newerBookBody.book.progressPercent).toBe(80);

    // Anotação
    const noteId = crypto.randomUUID();
    await app.request(`/api/books/${bookId}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: noteId,
        type: 'pensamento',
        content: 'Nota T2',
        updatedAt: t2,
      }),
    });

    const staleNotePatch = await app.request(`/api/notes/${noteId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Nota T1', updatedAt: t1 }),
    });
    expect(staleNotePatch.status).toBe(200);
    expect(((await staleNotePatch.json()) as { note: Note }).note.content).toBe('Nota T2');

    const newerNotePatch = await app.request(`/api/notes/${noteId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Nota T3', updatedAt: t3 }),
    });
    expect(newerNotePatch.status).toBe(200);
    expect(((await newerNotePatch.json()) as { note: Note }).note.content).toBe('Nota T3');

    // Prateleira + vínculos
    const shelfId = crypto.randomUUID();
    await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ id: shelfId, name: 'Prateleira T2', updatedAt: t2 }),
    });

    const staleShelfPatch = await app.request(`/api/shelves/${shelfId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Prateleira T1', updatedAt: t1 }),
    });
    expect(staleShelfPatch.status).toBe(200);
    expect(((await staleShelfPatch.json()) as { shelf: Shelf }).shelf.name).toBe('Prateleira T2');

    const staleShelfBooks = await app.request(`/api/shelves/${shelfId}/books`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ bookIds: [bookId], updatedAt: t1 }),
    });
    expect(staleShelfBooks.status).toBe(200);
    expect(((await staleShelfBooks.json()) as ShelfBooksResponse).bookShelves).toHaveLength(0);

    const newerShelfBooks = await app.request(`/api/shelves/${shelfId}/books`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ bookIds: [bookId], updatedAt: t3 }),
    });
    expect(newerShelfBooks.status).toBe(200);
    expect(((await newerShelfBooks.json()) as ShelfBooksResponse).bookShelves).toHaveLength(1);

    // Série
    const seriesId = newerBookBody.book.seriesId;
    expect(seriesId).toBeTruthy();

    const staleSeriesPatch = await app.request(`/api/series/${seriesId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Série Antiga T1', updatedAt: t1 }),
    });
    expect(staleSeriesPatch.status).toBe(200);
    expect(((await staleSeriesPatch.json()) as RenameSeriesResponse).series.name).toBe(
      'Série Original',
    );

    const newerSeriesPatch = await app.request(`/api/series/${seriesId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Série Atualizada T3', updatedAt: t3 }),
    });
    expect(newerSeriesPatch.status).toBe(200);
    expect(((await newerSeriesPatch.json()) as RenameSeriesResponse).series.name).toBe(
      'Série Atualizada T3',
    );
  });
});
