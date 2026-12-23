import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type RawHardcoverSeriesDetection,
  type SeriesDetectionQuery,
} from '@server/metadata/types.js';
import type { Book, BootstrapResponse } from '@shared/books.js';
import type {
  DetectSeriesResponse,
  DismissKnownVolumeResponse,
  RefreshSeriesResponse,
  RenameSeriesResponse,
} from '@shared/series.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

function createStubMetadataClient(
  detectHandler: (input: SeriesDetectionQuery) => Promise<RawHardcoverSeriesDetection | null> = async () =>
    null,
) {
  const detectCalls: SeriesDetectionQuery[] = [];
  const client: BookMetadataClient = {
    async searchHardcover() {
      return [];
    },
    async searchHardcoverCovers() {
      return [];
    },
    async lookupHardcoverByIsbn() {
      return null;
    },
    async detectHardcoverSeries(input) {
      detectCalls.push(input);
      return detectHandler(input);
    },
    async searchGoogleBooks() {
      return [];
    },
    async lookupGoogleBooksByIsbn() {
      return null;
    },
    async lookupBrasilApiByIsbn() {
      return null;
    },
    async searchOpenLibrary() {
      return [];
    },
    async lookupOpenLibraryByIsbn() {
      return null;
    },
  };
  return { client, detectCalls };
}

describe('API de Séries (Hardcover sem IA) e volumes conhecidos', () => {
  const handles: TestDatabaseHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        await handle.close();
      }
    }
  });

  async function setupAuthenticated(options: {
    metadataClient?: BookMetadataClient;
  } = {}) {
    const handle = await createTestDatabase();
    handles.push(handle);
    const app = createApp({
      db: handle.db,
      env: TEST_ENV,
      // Provedor de IA propositalmente omitido/sem chave: Séries não depende de LLM
      bookMetadataClient: options.metadataClient ?? createStubMetadataClient().client,
    });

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

  it('POST /api/series/detect exige sessão, consulta exclusivamente a Hardcover sem IA, respeita privacidade e retorna volumes com externalRatingSource', async () => {
    const stub = createStubMetadataClient(async () => ({
      seriesName: 'Trilogia da Neblina',
      volumeNumber: 1,
      knownVolumes: [
        {
          title: 'O Império Final',
          authors: ['Brandon Sanderson'],
          volumeNumber: 1,
          isbn: '9788580448870',
          coverUrl: 'https://assets.hardcover.app/imperio-final.jpg',
          externalRating: 4.62,
          externalRatingsCount: 15200,
        },
        {
          title: 'O Poço da Ascensão',
          authors: ['Brandon Sanderson'],
          volumeNumber: 2,
          isbn: '9788580448887',
          coverUrl: 'http://assets.hardcover.app/poco-da-ascensao.jpg',
          externalRating: 4.45,
          externalRatingsCount: 11240,
        },
        {
          title: 'O Herói das Eras',
          authors: ['Brandon Sanderson'],
          volumeNumber: 3,
          isbn: null,
          coverUrl: null,
          externalRating: null,
          externalRatingsCount: 99, // deve virar null por invariante
        },
      ],
    }));

    const { app, cookie } = await setupAuthenticated({
      metadataClient: stub.client,
    });

    const unauthRes = await app.request('/api/series/detect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'O Império Final', authors: ['Brandon Sanderson'] }),
    });
    expect(unauthRes.status).toBe(401);

    const detectRes = await app.request('/api/series/detect', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'O Império Final',
        authors: ['Brandon Sanderson'],
        language: 'Português',
        // Campos privados que jamais podem ser repassados à Hardcover
        impressionText: 'Minha impressão secreta',
        notes: ['Anotação privada'],
        shelves: ['Prateleira secreta'],
        ratingHalfStars: 10,
      }),
    });

    expect(detectRes.status).toBe(200);
    const data = (await detectRes.json()) as DetectSeriesResponse;
    expect(data.found).toBe(true);
    expect(data.warning).toBeUndefined();
    expect(data.seriesName).toBe('Trilogia da Neblina');
    expect(data.volumeNumber).toBe(1);
    expect(data.knownVolumes).toHaveLength(3);

    // Garante fronteira estrita de privacidade na chamada à Hardcover
    expect(stub.detectCalls).toHaveLength(1);
    expect(Object.keys(stub.detectCalls[0]!).sort()).toEqual(['authors', 'language', 'title']);
    expect(stub.detectCalls[0]).toEqual({
      title: 'O Império Final',
      authors: ['Brandon Sanderson'],
      language: 'Português',
    });

    const vol2 = data.knownVolumes.find((v) => v.volumeNumber === 2);
    expect(vol2).toMatchObject({
      title: 'O Poço da Ascensão',
      isbn: '9788580448887',
      coverUrl: 'https://assets.hardcover.app/poco-da-ascensao.jpg',
      externalRating: 4.45,
      externalRatingsCount: 11240,
      externalRatingSource: 'hardcover',
    });
    const vol3 = data.knownVolumes.find((v) => v.volumeNumber === 3);
    expect(vol3).toMatchObject({
      externalRating: null,
      externalRatingsCount: null,
      externalRatingSource: null,
    });
  });

  it('POST /api/series/detect repassa externalWorkId opcional, persiste externalProvider/externalWorkId em series_known_volumes e faz backfill no refresh sem alterar a tabela books', async () => {
    const stub = createStubMetadataClient(async () => ({
      seriesName: 'Crônicas de Duna',
      volumeNumber: 1,
      knownVolumes: [
        {
          title: 'Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 1,
          isbn: '9788576573135',
          coverUrl: 'https://assets.hardcover.app/duna.jpg',
          externalRating: 4.6,
          externalRatingsCount: 15000,
          externalProvider: 'hardcover',
          externalWorkId: '100',
        },
        {
          title: 'Messias de Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 2,
          isbn: '9788576573142',
          coverUrl: 'https://assets.hardcover.app/messias.jpg',
          externalRating: 4.3,
          externalRatingsCount: 9200,
          externalProvider: 'hardcover',
          externalWorkId: '101',
        },
      ],
    }));

    const { app, cookie } = await setupAuthenticated({ metadataClient: stub.client });

    // 1. detect repassa externalWorkId e devolve externalProvider/externalWorkId nos volumes conhecidos
    const detectRes = await app.request('/api/series/detect', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        language: 'Português',
        externalWorkId: '100',
        impressionText: 'Não pode ser repassado',
      }),
    });
    expect(detectRes.status).toBe(200);
    const detected = (await detectRes.json()) as DetectSeriesResponse;
    expect(stub.detectCalls[0]).toEqual({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'Português',
      externalWorkId: '100',
    });
    expect(detected.knownVolumes[1]).toMatchObject({
      title: 'Messias de Duna',
      externalProvider: 'hardcover',
      externalWorkId: '101',
    });

    // 2. Cria Livro com volume legado (sem externalWorkId) + volume novo (com externalWorkId)
    const createRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        language: 'Português',
        seriesName: 'Crônicas de Duna',
        seriesVolume: 1,
        seriesKnownVolumes: [
          {
            title: 'Messias de Duna',
            authors: ['Frank Herbert'],
            volumeNumber: 2,
          },
          {
            title: 'Filhos de Duna',
            authors: ['Frank Herbert'],
            volumeNumber: 3,
            externalProvider: 'hardcover',
            externalWorkId: '102',
          },
        ],
      }),
    });
    expect(createRes.status).toBe(201);
    const createdBook = ((await createRes.json()) as { book: Book }).book;
    expect('externalProvider' in createdBook).toBe(false);
    expect('externalWorkId' in createdBook).toBe(false);

    const beforeBootstrap = (await (
      await app.request('/api/bootstrap', { headers: { cookie } })
    ).json()) as BootstrapResponse;
    const legacyBefore = beforeBootstrap.seriesKnownVolumes.find(
      (v) => v.title === 'Messias de Duna',
    );
    const newBefore = beforeBootstrap.seriesKnownVolumes.find(
      (v) => v.title === 'Filhos de Duna',
    );
    expect(legacyBefore).toMatchObject({ externalProvider: null, externalWorkId: null });
    expect(newBefore).toMatchObject({ externalProvider: 'hardcover', externalWorkId: '102' });

    // 3. Refresh faz backfill automático de externalProvider/externalWorkId no volume legado
    const refreshRes = await app.request(`/api/series/${createdBook.seriesId}/refresh`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(refreshRes.status).toBe(200);
    const refreshed = (await refreshRes.json()) as RefreshSeriesResponse;
    expect(refreshed.updatedCount).toBe(1);
    expect(
      refreshed.knownVolumes.find((v) => v.title === 'Messias de Duna'),
    ).toMatchObject({
      externalProvider: 'hardcover',
      externalWorkId: '101',
    });
    expect(
      refreshed.knownVolumes.find((v) => v.title === 'Filhos de Duna'),
    ).toMatchObject({
      externalProvider: 'hardcover',
      externalWorkId: '102',
    });
  });

  it('POST /api/series/detect retorna resposta vazia limpa para obra sem Série e degrada com warning em token ausente, 429 ou erro da Hardcover', async () => {
    const emptyStub = createStubMetadataClient(async () => null);
    const { app: emptyApp, cookie: emptyCookie } = await setupAuthenticated({
      metadataClient: emptyStub.client,
    });

    const emptyRes = await emptyApp.request('/api/series/detect', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: emptyCookie },
      body: JSON.stringify({
        title: 'Livro Único',
        authors: ['Autora Independente'],
        language: 'Português',
      }),
    });
    expect(emptyRes.status).toBe(200);
    const emptyBody = (await emptyRes.json()) as DetectSeriesResponse;
    expect(emptyBody).toEqual({
      found: false,
      seriesName: null,
      volumeNumber: null,
      knownVolumes: [],
    });
    expect(emptyBody.warning).toBeUndefined();

    // Token ausente, 429 e erro degradam graciosamente com HTTP 200 e warning
    const reasons: Array<'missing_token' | 'rate_limited' | 'request_failed'> = [
      'missing_token',
      'rate_limited',
      'request_failed',
    ];
    for (const reason of reasons) {
      const failingStub = createStubMetadataClient(async () => {
        throw new HardcoverUnavailableError(reason, `Simulated ${reason}`);
      });
      const { app, cookie } = await setupAuthenticated({ metadataClient: failingStub.client });

      const res = await app.request('/api/series/detect', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          title: 'O Império Final',
          authors: ['Brandon Sanderson'],
          language: 'Português',
        }),
      });

      expect(res.status).toBe(200);
      const body = (await res.json()) as DetectSeriesResponse;
      expect(body.found).toBe(false);
      expect(body.seriesName).toBeNull();
      expect(body.volumeNumber).toBeNull();
      expect(body.knownVolumes).toEqual([]);
      expect(body.warning).toBeTruthy();
      expect(body.warning).toContain('Hardcover');
    }
  });

  it('cria Série automaticamente ao vincular Livro, suporta volumes decimais, persiste volumes conhecidos e limpa Série órfã ao desvincular ou excluir', async () => {
    const { app, cookie } = await setupAuthenticated();

    const createFirstRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'A Lâmina da Assassina',
        authors: ['Sarah J. Maas'],
        seriesName: 'Trono de Vidro',
        seriesVolume: 0.5,
        seriesKnownVolumes: [
          { title: 'A Lâmina da Assassina', authors: ['Sarah J. Maas'], volumeNumber: 0.5 },
          { title: 'Trono de Vidro', authors: ['Sarah J. Maas'], volumeNumber: 1 },
          { title: 'Coroa da Meia-Noite', authors: ['Sarah J. Maas'], volumeNumber: 2 },
        ],
      }),
    });
    expect(createFirstRes.status).toBe(201);
    const firstBook = ((await createFirstRes.json()) as { book: Book }).book;
    expect(firstBook.seriesId).toBeTruthy();
    expect(firstBook.seriesVolume).toBe(0.5);

    // Segundo livro com nome com acento/caixa diferente reutiliza a mesma Série
    const createSecondRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Coroa da Meia-Noite',
        authors: ['Sarah J. Maas'],
        seriesName: '  TRONO DE VIDRO  ',
        seriesVolume: 1.5,
      }),
    });
    expect(createSecondRes.status).toBe(201);
    const secondBook = ((await createSecondRes.json()) as { book: Book }).book;
    expect(secondBook.seriesId).toBe(firstBook.seriesId);
    expect(secondBook.seriesVolume).toBe(1.5);

    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    expect(bootstrapRes.status).toBe(200);
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.series).toHaveLength(1);
    expect(bootstrap.series[0]).toMatchObject({
      id: firstBook.seriesId,
      name: 'Trono de Vidro',
      normalizedName: 'trono de vidro',
    });
    expect(bootstrap.seriesKnownVolumes).toHaveLength(3);

    // Desvincular o primeiro livro mantém a Série porque ainda há o segundo
    const unlinkFirstRes = await app.request(`/api/books/${firstBook.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ seriesName: null }),
    });
    expect(unlinkFirstRes.status).toBe(200);
    const unlinkedFirst = ((await unlinkFirstRes.json()) as { book: Book }).book;
    expect(unlinkedFirst.seriesId).toBeNull();
    expect(unlinkedFirst.seriesVolume).toBeNull();

    const afterFirstUnlink = (await (
      await app.request('/api/bootstrap', { headers: { cookie } })
    ).json()) as BootstrapResponse;
    expect(afterFirstUnlink.series).toHaveLength(1);

    // Excluir o último livro da Série remove a Série órfã e seus volumes conhecidos
    const deleteSecondRes = await app.request(`/api/books/${secondBook.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteSecondRes.status).toBe(200);

    const afterLastDelete = (await (
      await app.request('/api/bootstrap', { headers: { cookie } })
    ).json()) as BootstrapResponse;
    expect(afterLastDelete.series).toEqual([]);
    expect(afterLastDelete.seriesKnownVolumes).toEqual([]);

    // Também remove Série órfã e volumes conhecidos ao desvincular o último Livro via PATCH
    const soloBook = ((await (
      await app.request('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          title: 'O Nome do Vento',
          authors: ['Patrick Rothfuss'],
          seriesName: 'A Crônica do Matador do Rei',
          seriesVolume: 1,
          seriesKnownVolumes: [
            { title: 'O Temor do Sábio', authors: ['Patrick Rothfuss'], volumeNumber: 2 },
          ],
        }),
      })
    ).json()) as { book: Book }).book;
    expect(soloBook.seriesId).toBeTruthy();

    const unlinkLastRes = await app.request(`/api/books/${soloBook.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ seriesName: null }),
    });
    expect(unlinkLastRes.status).toBe(200);

    const afterLastUnlink = (await (
      await app.request('/api/bootstrap', { headers: { cookie } })
    ).json()) as BootstrapResponse;
    expect(afterLastUnlink.series).toEqual([]);
    expect(afterLastUnlink.seriesKnownVolumes).toEqual([]);
  });

  it('renomeia Série e unifica automaticamente quando o nome normalizado coincide com outra Série existente', async () => {
    const { app, cookie } = await setupAuthenticated();

    const b1 = ((await (
      await app.request('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          title: 'Duna',
          authors: ['Frank Herbert'],
          seriesName: 'Crônicas de Duna',
          seriesVolume: 1,
          seriesKnownVolumes: [
            { title: 'Messias de Duna', authors: ['Frank Herbert'], volumeNumber: 2 },
          ],
        }),
      })
    ).json()) as { book: Book }).book;

    const b2 = ((await (
      await app.request('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          title: 'Filhos de Duna',
          authors: ['Frank Herbert'],
          seriesName: 'Saga Duna',
          seriesVolume: 3,
          seriesKnownVolumes: [
            { title: 'Messias de Duna', authors: ['Frank Herbert'], volumeNumber: 2 },
            { title: 'Imperador Deus de Duna', authors: ['Frank Herbert'], volumeNumber: 4 },
          ],
        }),
      })
    ).json()) as { book: Book }).book;

    expect(b1.seriesId).not.toBe(b2.seriesId);

    // Renomear "Saga Duna" para "Cronicas de Duna" (mesmo normalized_name) funde as duas Séries
    const mergeRes = await app.request(`/api/series/${b2.seriesId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Crônicas de Duna' }),
    });
    expect(mergeRes.status).toBe(200);
    const merged = (await mergeRes.json()) as RenameSeriesResponse;
    expect(merged.series.id).toBe(b1.seriesId);
    expect(merged.mergedFromId).toBe(b2.seriesId);
    expect(merged.movedBookIds).toEqual([b2.id]);

    const bootstrap = (await (
      await app.request('/api/bootstrap', { headers: { cookie } })
    ).json()) as BootstrapResponse;
    expect(bootstrap.series).toHaveLength(1);
    expect(bootstrap.books.every((book) => book.seriesId === b1.seriesId)).toBe(true);
    // Volumes conhecidos unificados sem duplicar "Messias de Duna"
    expect(bootstrap.seriesKnownVolumes.map((v) => v.title).sort()).toEqual([
      'Imperador Deus de Duna',
      'Messias de Duna',
    ]);
  });

  it('POST /api/series/:id/refresh atualiza volumes conhecidos via Hardcover persistindo externalRatingSource, preservando volumes dispensados e degradando com warning', async () => {
    let shouldRateLimit = false;
    const stub = createStubMetadataClient(async () => {
      if (shouldRateLimit) {
        throw new HardcoverUnavailableError('rate_limited', 'HTTP 429');
      }
      return {
        seriesName: 'A Roda do Tempo',
        volumeNumber: 1,
        knownVolumes: [
          {
            title: 'O Olho do Mundo',
            authors: ['Robert Jordan'],
            volumeNumber: 1,
            isbn: '9788580573794',
            coverUrl: 'https://assets.hardcover.app/olho-do-mundo.jpg',
            externalRating: 4.4,
            externalRatingsCount: 22100,
          },
          {
            title: 'A Grande Caçada',
            authors: ['Robert Jordan'],
            volumeNumber: 2,
            isbn: '9788580574913',
            coverUrl: 'https://assets.hardcover.app/grande-cacada.jpg',
            externalRating: 4.5,
            externalRatingsCount: 18900,
          },
          {
            title: 'O Dragão Renascido',
            authors: ['Robert Jordan'],
            volumeNumber: 3,
            isbn: '9788580575996',
            coverUrl: 'https://assets.hardcover.app/dragao-renascido.jpg',
            externalRating: 4.55,
            externalRatingsCount: 17400,
          },
        ],
      };
    });

    const { app, cookie } = await setupAuthenticated({ metadataClient: stub.client });

    const createdBook = ((await (
      await app.request('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          title: 'O Olho do Mundo',
          authors: ['Robert Jordan'],
          language: 'Português',
          readingStatus: 'lendo',
          impressionText: 'Texto privado que nunca pode ir à Hardcover',
          seriesName: 'A Roda do Tempo',
          seriesVolume: 1,
          seriesKnownVolumes: [
            { title: 'A Grande Caçada', authors: ['Robert Jordan'], volumeNumber: 2 },
          ],
        }),
      })
    ).json()) as { book: Book }).book;

    const initialBootstrap = (await (
      await app.request('/api/bootstrap', { headers: { cookie } })
    ).json()) as BootstrapResponse;
    const vol2 = initialBootstrap.seriesKnownVolumes[0]!;

    // Dispensar volume 2
    const dismissRes = await app.request(
      `/api/series/${createdBook.seriesId}/known-volumes/${vol2.id}`,
      { method: 'DELETE', headers: { cookie } },
    );
    expect(dismissRes.status).toBe(200);
    const dismissed = (await dismissRes.json()) as DismissKnownVolumeResponse;
    expect(dismissed.dismissedId).toBe(vol2.id);
    expect(dismissed.volume.dismissed).toBe(true);

    // Atualizar volumes conhecidos adiciona vol 1 e vol 3 com externalRatingSource='hardcover' e mantém vol 2 dispensado
    const refreshRes = await app.request(`/api/series/${createdBook.seriesId}/refresh`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(refreshRes.status).toBe(200);
    const refreshed = (await refreshRes.json()) as RefreshSeriesResponse;
    expect(refreshed.warning).toBeUndefined();
    expect(refreshed.addedCount).toBe(2); // vol 1 + vol 3
    expect(refreshed.knownVolumes.find((v) => v.id === vol2.id)?.dismissed).toBe(true);
    const vol3 = refreshed.knownVolumes.find((v) => v.title === 'O Dragão Renascido');
    expect(vol3).toMatchObject({
      isbn: '9788580575996',
      coverUrl: 'https://assets.hardcover.app/dragao-renascido.jpg',
      externalRating: 4.55,
      externalRatingsCount: 17400,
      externalRatingSource: 'hardcover',
    });

    // Verifica persistência de externalRatingSource no bootstrap
    const afterRefreshBootstrap = (await (
      await app.request('/api/bootstrap', { headers: { cookie } })
    ).json()) as BootstrapResponse;
    expect(
      afterRefreshBootstrap.seriesKnownVolumes.find((v) => v.title === 'O Dragão Renascido')
        ?.externalRatingSource,
    ).toBe('hardcover');

    // Verifica que o refresh só enviou título, Autores e idioma
    expect(stub.detectCalls).toHaveLength(1);
    expect(Object.keys(stub.detectCalls[0]!).sort()).toEqual(['authors', 'language', 'title']);

    // Quando Hardcover sofre 429, degrada com warning preservando os volumes já salvos
    shouldRateLimit = true;
    const degradedRes = await app.request(`/api/series/${createdBook.seriesId}/refresh`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(degradedRes.status).toBe(200);
    const degraded = (await degradedRes.json()) as RefreshSeriesResponse;
    expect(degraded.warning).toContain('Hardcover');
    expect(degraded.addedCount).toBe(0);
    expect(degraded.updatedCount).toBe(0);
    expect(degraded.knownVolumes).toHaveLength(3);
  });
});
