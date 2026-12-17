import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import {
  LIBRARY_EXPORT_SCHEMA_VERSION,
  type LibraryExportPayload,
} from '@shared/export.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

describe('API de exportação da Biblioteca (GET /api/export)', () => {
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

  it('rejeita requisição sem sessão com 401 e retorna JSON versionado com cabeçalhos de download quando autenticada', async () => {
    const { app, cookie } = await setupAuthenticated();

    const unauthRes = await app.request('/api/export');
    expect(unauthRes.status).toBe(401);

    const res = await app.request('/api/export', {
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="biblioteca-pessoal-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(res.headers.get('cache-control')).toBe('no-store');

    const payload = (await res.json()) as LibraryExportPayload;
    expect(payload.schemaVersion).toBe(LIBRARY_EXPORT_SCHEMA_VERSION);
    expect(typeof payload.exportedAt).toBe('string');
    expect(Number.isNaN(Date.parse(payload.exportedAt))).toBe(false);
    expect(payload.books).toEqual([]);
    expect(payload.notes).toEqual([]);
    expect(payload.shelves).toEqual([]);
    expect(payload.bookShelves).toEqual([]);
    expect(payload.series).toEqual([]);
    expect(payload.seriesKnownVolumes).toEqual([]);
    expect(payload.dismissedRecommendations).toEqual([]);
  });

  it('exporta com integridade completa todas as entidades de domínio populadas sem expor dados de sessão ou cache', async () => {
    const { app, cookie } = await setupAuthenticated();

    const shelfAId = crypto.randomUUID();
    const shelfBId = crypto.randomUUID();
    const book1Id = crypto.randomUUID();
    const book2Id = crypto.randomUUID();
    const note1Id = crypto.randomUUID();
    const note2Id = crypto.randomUUID();

    expect(
      (
        await app.request('/api/shelves', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ id: shelfAId, name: 'Fantasia Favorita' }),
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await app.request('/api/shelves', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ id: shelfBId, name: 'Clássicos' }),
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await app.request('/api/books', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({
            id: book1Id,
            title: 'O Nome do Vento',
            authors: ['Patrick Rothfuss'],
            isbn: '9788599296493',
            language: 'pt',
            publisher: 'Arqueiro',
            publishedYear: 2009,
            totalPages: 656,
            synopsis: 'A história de Kvothe.',
            formats: ['fisico', 'ebook'],
            genres: ['Fantasia'],
            ownershipStatus: 'no_acervo',
            readingStatus: 'lido',
            currentPage: 656,
            progressPercent: 100,
            startedAt: '2026-01-10',
            finishedAt: '2026-01-25',
            ratingHalfStars: 10,
            impressionText: 'Prosa envolvente do começo ao fim.',
            isFavorite: true,
            externalRating: 4.7,
            externalRatingsCount: 5300,
            externalRatingSource: 'hardcover',
            shelfIds: [shelfAId, shelfBId],
            seriesName: 'A Crônica do Matador do Rei',
            seriesVolume: 1,
            seriesKnownVolumes: [
              { title: 'As Portas de Pedra', volumeNumber: 3 },
              {
                title: 'A Música do Silêncio',
                volumeNumber: 2.5,
                externalRating: 4.1,
                externalRatingsCount: 920,
                externalRatingSource: 'open_library',
              },
              {
                title: 'O Temor do Sábio',
                volumeNumber: 2,
                externalRating: 4.6,
                externalRatingsCount: 4100,
                externalRatingSource: 'hardcover',
              },
            ],
          }),
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await app.request('/api/books', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({
            id: book2Id,
            title: 'Livro Abandonado',
            authors: ['Autora Exemplo'],
            ownershipStatus: 'nao_possuo',
            readingStatus: 'abandonado',
            progressPercent: 35,
            abandonmentReason: 'momento_errado',
            abandonmentNote: 'Quero retomar nas férias.',
          }),
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await app.request(`/api/books/${book1Id}/notes`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({
            id: note1Id,
            type: 'citacao',
            content: 'Era uma noite de silêncio em três partes.',
            progressRefPage: 12,
          }),
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await app.request(`/api/books/${book1Id}/notes`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({
            id: note2Id,
            type: 'pensamento',
            content: 'A construção da Universidade é excelente.',
            progressRefPercent: 45,
          }),
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await app.request('/api/recommendations/dismiss', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({
            title: 'Recomendação Dispensada',
            authors: ['Outro Autor'],
          }),
        })
      ).status,
    ).toBe(200);

    const exportRes = await app.request('/api/export', {
      headers: { cookie },
    });
    expect(exportRes.status).toBe(200);

    const rawText = await exportRes.text();
    const payload = JSON.parse(rawText) as LibraryExportPayload & Record<string, unknown>;

    expect(Object.keys(payload).sort()).toEqual([
      'bookShelves',
      'books',
      'dismissedRecommendations',
      'exportedAt',
      'notes',
      'schemaVersion',
      'series',
      'seriesKnownVolumes',
      'shelves',
    ]);
    expect(payload.schemaVersion).toBe(1);

    expect(payload.books).toHaveLength(2);
    const exportedBook1 = payload.books.find((b) => b.id === book1Id);
    const exportedBook2 = payload.books.find((b) => b.id === book2Id);
    expect(exportedBook1).toMatchObject({
      id: book1Id,
      title: 'O Nome do Vento',
      authors: ['Patrick Rothfuss'],
      isbn: '9788599296493',
      formats: ['fisico', 'ebook'],
      genres: ['Fantasia'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      ratingHalfStars: 10,
      impressionText: 'Prosa envolvente do começo ao fim.',
      isFavorite: true,
      externalRating: 4.7,
      externalRatingsCount: 5300,
      externalRatingSource: 'hardcover',
      seriesVolume: 1,
    });
    expect(exportedBook2).toMatchObject({
      id: book2Id,
      title: 'Livro Abandonado',
      readingStatus: 'abandonado',
      abandonmentReason: 'momento_errado',
      abandonmentNote: 'Quero retomar nas férias.',
      externalRating: null,
      externalRatingSource: null,
    });

    expect(payload.notes).toHaveLength(2);
    expect(payload.notes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: note1Id,
          bookId: book1Id,
          type: 'citacao',
          content: 'Era uma noite de silêncio em três partes.',
          progressRefPage: 12,
        }),
        expect.objectContaining({
          id: note2Id,
          bookId: book1Id,
          type: 'pensamento',
          content: 'A construção da Universidade é excelente.',
          progressRefPercent: 45,
        }),
      ]),
    );

    expect(payload.shelves.map((s) => s.name)).toEqual(['Clássicos', 'Fantasia Favorita']);
    expect(payload.bookShelves).toHaveLength(2);
    expect(payload.bookShelves).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bookId: book1Id, shelfId: shelfAId }),
        expect.objectContaining({ bookId: book1Id, shelfId: shelfBId }),
      ]),
    );

    expect(payload.series).toHaveLength(1);
    expect(payload.series[0]?.name).toBe('A Crônica do Matador do Rei');
    expect(exportedBook1?.seriesId).toBe(payload.series[0]?.id);

    expect(payload.seriesKnownVolumes.map((v) => v.volumeNumber)).toEqual([2, 2.5, 3]);
    expect(payload.seriesKnownVolumes.map((v) => v.title)).toEqual([
      'O Temor do Sábio',
      'A Música do Silêncio',
      'As Portas de Pedra',
    ]);
    expect(payload.seriesKnownVolumes.map((v) => v.externalRatingSource)).toEqual([
      'hardcover',
      'open_library',
      null,
    ]);

    expect(payload.dismissedRecommendations).toHaveLength(1);
    expect(payload.dismissedRecommendations[0]).toMatchObject({
      title: 'Recomendação Dispensada',
      authors: ['Outro Autor'],
    });
  });
});
