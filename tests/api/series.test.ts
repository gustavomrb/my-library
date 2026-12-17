import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import {
  LlmProviderUnavailableError,
  type LlmProvider,
  type LlmSeriesDetectionResult,
  type SeriesDetectionInput,
} from '@server/llm/types.js';
import type { BookMetadataClient, RawExternalBook } from '@server/metadata/types.js';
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
  resultsByQuery: Record<string, RawExternalBook[]> = {},
): BookMetadataClient {
  return {
    async searchHardcover() {
      return [];
    },
    async searchHardcoverCovers() {
      return [];
    },
    async lookupHardcoverByIsbn() {
      return null;
    },
    async searchGoogleBooks(query) {
      for (const [needle, items] of Object.entries(resultsByQuery)) {
        if (query.toLowerCase().includes(needle.toLowerCase())) {
          return items;
        }
      }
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
}

function createFakeLlmProvider(
  handler: (input: SeriesDetectionInput) => Promise<LlmSeriesDetectionResult>,
) {
  const calls: SeriesDetectionInput[] = [];
  const provider: LlmProvider = {
    async detectSeries(input) {
      calls.push(input);
      return handler(input);
    },
    async generateRecommendations() {
      return { forYou: [], becauseYouRead: [] };
    },
  };
  return { provider, calls };
}

describe('API de Séries, detecção via IA e volumes conhecidos', () => {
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
    llmProvider?: LlmProvider;
    metadataClient?: BookMetadataClient;
  } = {}) {
    const handle = await createTestDatabase();
    handles.push(handle);
    const app = createApp({
      db: handle.db,
      env: TEST_ENV,
      llmProvider: options.llmProvider,
      bookMetadataClient: options.metadataClient ?? createStubMetadataClient(),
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

  it('POST /api/series/detect exige sessão, envia apenas título, Autores e idioma ao LlmProvider e valida volumes via BookMetadataClient', async () => {
    const fakeLlm = createFakeLlmProvider(async () => ({
      seriesName: 'Trilogia da Neblina',
      volumeNumber: 1,
      knownVolumes: [
        { title: 'O Império Final', authors: ['Brandon Sanderson'], volumeNumber: 1 },
        { title: 'O Poço da Ascensão', authors: ['Brandon Sanderson'], volumeNumber: 2 },
        { title: 'O Herói das Eras', authors: ['Brandon Sanderson'], volumeNumber: 3 },
      ],
    }));

    const metadataClient = createStubMetadataClient({
      'poço da ascensão': [
        {
          provider: 'google_books',
          externalId: 'gb-vol-2',
          title: 'O Poço da Ascensão',
          authors: ['Brandon Sanderson'],
          isbn: '9788580448887',
          language: 'pt',
          publisher: 'Leya',
          publishedYear: 2015,
          totalPages: 784,
          synopsis: 'Segundo volume.',
          rawCategories: ['Fantasy'],
          coverUrl: 'https://covers.example.com/poco-da-ascensao.jpg',
          externalRating: 4.5,
          externalRatingsCount: 1240,
        },
      ],
    });

    const { app, cookie } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
      metadataClient,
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
        // Campos extras que jamais podem vazar ao LlmProvider
        impressionText: 'Minha impressão secreta',
        notes: ['Anotação privada'],
        shelves: ['Prateleira secreta'],
        ratingHalfStars: 10,
      }),
    });

    expect(detectRes.status).toBe(200);
    const data = (await detectRes.json()) as DetectSeriesResponse;
    expect(data.found).toBe(true);
    expect(data.seriesName).toBe('Trilogia da Neblina');
    expect(data.volumeNumber).toBe(1);
    expect(data.knownVolumes).toHaveLength(3);

    // Garante privacidade estrita na fronteira do LlmProvider
    expect(fakeLlm.calls).toHaveLength(1);
    expect(Object.keys(fakeLlm.calls[0]!).sort()).toEqual(['authors', 'language', 'title']);
    expect(fakeLlm.calls[0]).toEqual({
      title: 'O Império Final',
      authors: ['Brandon Sanderson'],
      language: 'Português',
    });

    // Garante validação oportunista via BookMetadataClient
    const vol2 = data.knownVolumes.find((v) => v.volumeNumber === 2);
    expect(vol2).toMatchObject({
      title: 'O Poço da Ascensão',
      isbn: '9788580448887',
      coverUrl: 'https://covers.example.com/poco-da-ascensao.jpg',
      externalRating: 4.5,
      externalRatingsCount: 1240,
      externalRatingSource: 'google_books',
    });
    const vol3 = data.knownVolumes.find((v) => v.volumeNumber === 3);
    expect(vol3?.externalRatingSource).toBeNull();
  });

  it('POST /api/series/detect retorna 502 calmo quando o LlmProvider está indisponível', async () => {
    const failingLlm = createFakeLlmProvider(async () => {
      throw new LlmProviderUnavailableError();
    });
    const { app, cookie } = await setupAuthenticated({ llmProvider: failingLlm.provider });

    const res = await app.request('/api/series/detect', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'O Império Final',
        authors: ['Brandon Sanderson'],
        language: 'Português',
      }),
    });

    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('indisponível');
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

  it('POST /api/series/:id/refresh atualiza volumes conhecidos preservando volumes dispensados via DELETE', async () => {
    const fakeLlm = createFakeLlmProvider(async () => ({
      seriesName: 'A Roda do Tempo',
      volumeNumber: 1,
      knownVolumes: [
        { title: 'O Olho do Mundo', authors: ['Robert Jordan'], volumeNumber: 1 },
        { title: 'A Grande Caçada', authors: ['Robert Jordan'], volumeNumber: 2 },
        { title: 'O Dragão Renascido', authors: ['Robert Jordan'], volumeNumber: 3 },
      ],
    }));

    const { app, cookie } = await setupAuthenticated({ llmProvider: fakeLlm.provider });

    const createdBook = ((await (
      await app.request('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          title: 'O Olho do Mundo',
          authors: ['Robert Jordan'],
          language: 'Português',
          readingStatus: 'lendo',
          impressionText: 'Texto privado que nunca pode ir ao LLM',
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

    // Atualizar volumes conhecidos adiciona o vol 3 e mantém o vol 2 dispensado
    const refreshRes = await app.request(`/api/series/${createdBook.seriesId}/refresh`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(refreshRes.status).toBe(200);
    const refreshed = (await refreshRes.json()) as RefreshSeriesResponse;
    expect(refreshed.addedCount).toBe(2); // vol 1 + vol 3
    expect(refreshed.knownVolumes.find((v) => v.id === vol2.id)?.dismissed).toBe(true);
    expect(refreshed.knownVolumes.some((v) => v.title === 'O Dragão Renascido')).toBe(true);

    // Verifica que o refresh só enviou título, Autores e idioma
    expect(fakeLlm.calls).toHaveLength(1);
    expect(Object.keys(fakeLlm.calls[0]!).sort()).toEqual(['authors', 'language', 'title']);
  });
});
