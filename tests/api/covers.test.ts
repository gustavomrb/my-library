import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import { InMemoryCoverStorage } from '@server/covers/memory-storage.js';
import type { CoverStorage } from '@server/covers/types.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type RawExternalBook,
} from '@server/metadata/types.js';
import type { Book, BookResponse } from '@shared/books.js';
import { MAX_COVER_UPLOAD_BYTES, type BookCoversResponse } from '@shared/covers.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

function createFakeMetadataClient(
  overrides: Partial<BookMetadataClient> = {},
): BookMetadataClient {
  return {
    searchHardcover: vi.fn(async () => []),
    searchHardcoverCovers: vi.fn(async () => []),
    lookupHardcoverByIsbn: vi.fn(async () => null),
    detectHardcoverSeries: vi.fn(async () => null),
    searchGoogleBooks: vi.fn(async () => []),
    lookupGoogleBooksByIsbn: vi.fn(async () => null),
    lookupBrasilApiByIsbn: vi.fn(async () => null),
    searchOpenLibrary: vi.fn(async () => []),
    lookupOpenLibraryByIsbn: vi.fn(async () => null),
    ...overrides,
  };
}

describe('API de capas (busca externa, upload e remoção)', () => {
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
    bookMetadataClient?: BookMetadataClient;
    coverStorage?: CoverStorage;
  } = {}) {
    const handle = await createTestDatabase();
    handles.push(handle);
    const coverStorage = options.coverStorage ?? new InMemoryCoverStorage();
    const app = createApp({
      db: handle.db,
      env: TEST_ENV,
      bookMetadataClient: options.bookMetadataClient ?? createFakeMetadataClient(),
      coverStorage,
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

    return { app, cookie, coverStorage };
  }

  async function createSampleBook(
    app: ReturnType<typeof createApp>,
    cookie: string,
    overrides: Record<string, unknown> = {},
  ): Promise<Book> {
    const res = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'A Hora da Estrela',
        authors: ['Clarice Lispector'],
        ownershipStatus: 'no_acervo',
        ...overrides,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as BookResponse;
    return body.book;
  }

  it('GET /api/books/covers exige autenticação, combina Google Books e Open Library, sanitiza e deduplica URLs', async () => {
    const gbWithCover: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-1',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'http://books.google.com/books/content?id=gb-1&edge=curl',
      externalRating: null,
      externalRatingsCount: null,
    };
    const gbWithoutCover: RawExternalBook = {
      ...gbWithCover,
      externalId: 'gb-no-cover',
      coverUrl: null,
    };
    const olDuplicateCover: RawExternalBook = {
      ...gbWithCover,
      provider: 'open_library',
      externalId: 'ol-dup',
      coverUrl: 'https://books.google.com/books/content?id=gb-1',
    };
    const olUniqueCover: RawExternalBook = {
      provider: 'open_library',
      externalId: 'ol-2',
      title: 'Dune',
      authors: ['Frank Herbert'],
      isbn: '9780441172719',
      language: 'eng',
      publisher: 'Ace',
      publishedYear: 1990,
      totalPages: 896,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
      externalRating: null,
      externalRatingsCount: null,
    };

    const metadataClient = createFakeMetadataClient({
      searchGoogleBooks: vi.fn(async () => [gbWithCover, gbWithoutCover]),
      searchOpenLibrary: vi.fn(async () => [olDuplicateCover, olUniqueCover]),
    });

    const { app, cookie } = await setupAuthenticated({ bookMetadataClient: metadataClient });

    const unauthRes = await app.request('/api/books/covers?q=Duna');
    expect(unauthRes.status).toBe(401);

    const emptyRes = await app.request('/api/books/covers?q=', {
      headers: { cookie },
    });
    expect(emptyRes.status).toBe(400);

    const res = await app.request('/api/books/covers?q=Duna', {
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as BookCoversResponse;
    expect(body.query).toBe('Duna');
    expect(body.providersUsed).toEqual(['google_books', 'open_library']);
    expect(body.results).toHaveLength(2);
    expect(body.results[0]).toMatchObject({
      provider: 'google_books',
      title: 'Duna',
      coverUrl: 'https://books.google.com/books/content?id=gb-1',
      language: 'Português',
      publishedYear: 2017,
    });
    expect(body.results[1]).toMatchObject({
      provider: 'open_library',
      title: 'Dune',
      coverUrl: 'https://covers.openlibrary.org/b/id/12345-L.jpg',
      language: 'Inglês',
      publishedYear: 1990,
    });
  });

  it('GET /api/books/covers tolera falha parcial de um provedor e retorna 502 se todos falharem', async () => {
    const partialClient = createFakeMetadataClient({
      searchGoogleBooks: vi.fn(async () => {
        throw new Error('Google down');
      }),
      searchOpenLibrary: vi.fn(async () => [
        {
          provider: 'open_library' as const,
          externalId: 'ol-1',
          title: 'Duna',
          authors: ['Frank Herbert'],
          isbn: null,
          language: 'por',
          publisher: null,
          publishedYear: 2017,
          totalPages: null,
          synopsis: null,
          rawCategories: [],
          coverUrl: 'https://covers.openlibrary.org/b/id/99-L.jpg',
          externalRating: null,
          externalRatingsCount: null,
        },
      ]),
    });

    const { app: partialApp, cookie: partialCookie } = await setupAuthenticated({
      bookMetadataClient: partialClient,
    });
    const partialRes = await partialApp.request('/api/books/covers?q=Duna', {
      headers: { cookie: partialCookie },
    });
    expect(partialRes.status).toBe(200);
    const partialBody = (await partialRes.json()) as BookCoversResponse;
    expect(partialBody.results).toHaveLength(1);
    expect(partialBody.providersUsed).toEqual(['open_library']);

    const failingClient = createFakeMetadataClient({
      searchHardcoverCovers: vi.fn(async () => {
        throw new HardcoverUnavailableError('request_failed', 'Hardcover down');
      }),
      searchGoogleBooks: vi.fn(async () => {
        throw new Error('Google down');
      }),
      searchOpenLibrary: vi.fn(async () => {
        throw new Error('OL down');
      }),
    });

    const { app: failingApp, cookie: failingCookie } = await setupAuthenticated({
      bookMetadataClient: failingClient,
    });
    const failingRes = await failingApp.request('/api/books/covers?q=Duna', {
      headers: { cookie: failingCookie },
    });
    expect(failingRes.status).toBe(502);
  });

  it('GET /api/books/covers inclui capas de edições da Hardcover (PT primeiro) combinadas com Google Books e Open Library, sanitizando e deduplicando URLs', async () => {
    const hcPtCover: RawExternalBook = {
      provider: 'hardcover',
      externalId: '100-ed-1002',
      title: 'Duna (Aleph)',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'http://assets.hardcover.app/duna-pt.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
    };
    const hcEnCover: RawExternalBook = {
      provider: 'hardcover',
      externalId: '100-ed-1001',
      title: 'Dune',
      authors: ['Frank Herbert'],
      isbn: '9780441172719',
      language: 'en',
      publisher: 'Ace',
      publishedYear: 1990,
      totalPages: 896,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'https://assets.hardcover.app/dune-en.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
    };
    const hcInvalidUrl: RawExternalBook = {
      ...hcEnCover,
      externalId: '100-ed-invalid',
      coverUrl: 'javascript:alert(1)',
    };
    const gbDuplicateOfHc: RawExternalBook = {
      ...hcPtCover,
      provider: 'google_books',
      externalId: 'gb-dup',
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
    };
    const gbUnique: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-1',
      title: 'Duna (Google)',
      authors: ['Frank Herbert'],
      isbn: null,
      language: 'pt',
      publisher: null,
      publishedYear: 2018,
      totalPages: null,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'http://books.google.com/books/content?id=gb-1&edge=curl',
      externalRating: null,
      externalRatingsCount: null,
    };
    const olUnique: RawExternalBook = {
      provider: 'open_library',
      externalId: 'ol-1',
      title: 'Dune (OL)',
      authors: ['Frank Herbert'],
      isbn: null,
      language: 'eng',
      publisher: null,
      publishedYear: 1965,
      totalPages: null,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'https://covers.openlibrary.org/b/id/555-L.jpg',
      externalRating: null,
      externalRatingsCount: null,
    };

    const metadataClient = createFakeMetadataClient({
      searchHardcoverCovers: vi.fn(async () => [hcPtCover, hcEnCover, hcInvalidUrl]),
      searchGoogleBooks: vi.fn(async () => [gbDuplicateOfHc, gbUnique]),
      searchOpenLibrary: vi.fn(async () => [olUnique]),
    });

    const { app, cookie } = await setupAuthenticated({ bookMetadataClient: metadataClient });
    const res = await app.request('/api/books/covers?q=Duna', {
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as BookCoversResponse;
    expect(body.warning).toBeUndefined();
    expect(body.providersUsed).toEqual(['hardcover', 'google_books', 'open_library']);
    expect(body.results.map((item) => ({ provider: item.provider, coverUrl: item.coverUrl }))).toEqual([
      { provider: 'hardcover', coverUrl: 'https://assets.hardcover.app/duna-pt.jpg' },
      { provider: 'hardcover', coverUrl: 'https://assets.hardcover.app/dune-en.jpg' },
      { provider: 'google_books', coverUrl: 'https://books.google.com/books/content?id=gb-1' },
      { provider: 'open_library', coverUrl: 'https://covers.openlibrary.org/b/id/555-L.jpg' },
    ]);
  });

  it('GET /api/books/covers degrada graciosamente com warning em ausência de token, 429 ou erro da Hardcover', async () => {
    const gbCover: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-fallback',
      title: 'Quarto de Despejo',
      authors: ['Carolina Maria de Jesus'],
      isbn: null,
      language: 'pt',
      publisher: 'Ática',
      publishedYear: 2014,
      totalPages: 200,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'https://books.googleusercontent.com/quarto.jpg',
      externalRating: null,
      externalRatingsCount: null,
    };

    const metadataClient = createFakeMetadataClient({
      searchHardcoverCovers: vi.fn(async (query) => {
        if (query === 'sem-token') {
          throw new HardcoverUnavailableError('missing_token', 'Token ausente');
        }
        if (query === 'limite-429') {
          throw new HardcoverUnavailableError('rate_limited', 'HTTP 429');
        }
        throw new HardcoverUnavailableError('request_failed', 'HTTP 500');
      }),
      searchGoogleBooks: vi.fn(async () => [gbCover]),
      searchOpenLibrary: vi.fn(async () => []),
    });

    const { app, cookie } = await setupAuthenticated({ bookMetadataClient: metadataClient });

    const noTokenRes = await app.request('/api/books/covers?q=sem-token', {
      headers: { cookie },
    });
    expect(noTokenRes.status).toBe(200);
    const noTokenBody = (await noTokenRes.json()) as BookCoversResponse;
    expect(noTokenBody.providersUsed).toEqual(['google_books']);
    expect(noTokenBody.results).toHaveLength(1);
    expect(noTokenBody.warning).toContain('HARDCOVER_API_TOKEN');

    const rateLimitRes = await app.request('/api/books/covers?q=limite-429', {
      headers: { cookie },
    });
    expect(rateLimitRes.status).toBe(200);
    const rateLimitBody = (await rateLimitRes.json()) as BookCoversResponse;
    expect(rateLimitBody.results).toHaveLength(1);
    expect(rateLimitBody.warning).toContain('Limite de consultas da Hardcover');

    const errorRes = await app.request('/api/books/covers?q=erro-hc', {
      headers: { cookie },
    });
    expect(errorRes.status).toBe(200);
    const errorBody = (await errorRes.json()) as BookCoversResponse;
    expect(errorBody.results).toHaveLength(1);
    expect(errorBody.warning).toContain('Hardcover está indisponível');
  });

  it('POST /api/covers/upload valida tamanho máximo de 300 KB, armazena no CoverStorage, atualiza o Livro e apaga o blob anterior na substituição', async () => {
    const storage = new InMemoryCoverStorage();
    const { app, cookie } = await setupAuthenticated({ coverStorage: storage });
    const book = await createSampleBook(app, cookie);

    // Rejeita arquivo acima de 300 KB
    const tooLargeForm = new FormData();
    tooLargeForm.append('bookId', book.id);
    tooLargeForm.append(
      'file',
      new File([new Uint8Array(MAX_COVER_UPLOAD_BYTES + 1)], 'grande.webp', {
        type: 'image/webp',
      }),
    );
    const tooLargeRes = await app.request('/api/covers/upload', {
      method: 'POST',
      headers: { cookie },
      body: tooLargeForm,
    });
    expect(tooLargeRes.status).toBe(413);
    expect(storage.size()).toBe(0);

    // Rejeita tipo MIME não suportado
    const wrongTypeForm = new FormData();
    wrongTypeForm.append('bookId', book.id);
    wrongTypeForm.append('file', new File([new Uint8Array(64)], 'doc.pdf', { type: 'application/pdf' }));
    const wrongTypeRes = await app.request('/api/covers/upload', {
      method: 'POST',
      headers: { cookie },
      body: wrongTypeForm,
    });
    expect(wrongTypeRes.status).toBe(400);

    // Primeiro upload válido
    const firstForm = new FormData();
    firstForm.append('bookId', book.id);
    firstForm.append(
      'file',
      new File([new Uint8Array(1024).fill(1)], 'capa-1.webp', { type: 'image/webp' }),
    );
    const firstRes = await app.request('/api/covers/upload', {
      method: 'POST',
      headers: { cookie },
      body: firstForm,
    });
    expect(firstRes.status).toBe(200);
    const firstBody = (await firstRes.json()) as BookResponse;
    expect(firstBody.book.coverSource).toBe('upload');
    expect(firstBody.book.coverUrl).toBeTruthy();
    const firstUrl = firstBody.book.coverUrl!;
    expect(storage.has(firstUrl)).toBe(true);
    expect(storage.size()).toBe(1);

    // Segundo upload substitui e remove o blob anterior
    const secondForm = new FormData();
    secondForm.append('bookId', book.id);
    secondForm.append(
      'file',
      new File([new Uint8Array(2048).fill(2)], 'capa-2.jpg', { type: 'image/jpeg' }),
    );
    const secondRes = await app.request('/api/covers/upload', {
      method: 'POST',
      headers: { cookie },
      body: secondForm,
    });
    expect(secondRes.status).toBe(200);
    const secondBody = (await secondRes.json()) as BookResponse;
    expect(secondBody.book.coverSource).toBe('upload');
    expect(secondBody.book.coverUrl).toBeTruthy();
    expect(secondBody.book.coverUrl).not.toBe(firstUrl);
    expect(storage.has(firstUrl)).toBe(false);
    expect(storage.has(secondBody.book.coverUrl!)).toBe(true);
    expect(storage.deletedUrls).toContain(firstUrl);
    expect(storage.size()).toBe(1);
  });

  it('DELETE /api/covers/:bookId remove o blob enviado e redefine o Livro para capa tipográfica', async () => {
    const storage = new InMemoryCoverStorage();
    const { app, cookie } = await setupAuthenticated({ coverStorage: storage });
    const book = await createSampleBook(app, cookie);

    const form = new FormData();
    form.append('bookId', book.id);
    form.append(
      'file',
      new File([new Uint8Array(512).fill(7)], 'capa.webp', { type: 'image/webp' }),
    );
    const uploadRes = await app.request('/api/covers/upload', {
      method: 'POST',
      headers: { cookie },
      body: form,
    });
    expect(uploadRes.status).toBe(200);
    const uploadedUrl = ((await uploadRes.json()) as BookResponse).book.coverUrl!;
    expect(storage.has(uploadedUrl)).toBe(true);

    const deleteRes = await app.request(`/api/covers/${book.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteRes.status).toBe(200);
    const deletedBody = (await deleteRes.json()) as BookResponse;
    expect(deletedBody.book.coverSource).toBe('typographic');
    expect(deletedBody.book.coverUrl).toBeNull();
    expect(storage.has(uploadedUrl)).toBe(false);
    expect(storage.deletedUrls).toContain(uploadedUrl);
  });

  it('DELETE /api/books/:id apaga o blob no CoverStorage quando cover_source === upload e ignora capas externas', async () => {
    const storage = new InMemoryCoverStorage();
    const { app, cookie } = await setupAuthenticated({ coverStorage: storage });

    const uploadedBook = await createSampleBook(app, cookie, { title: 'Livro com Upload' });
    const form = new FormData();
    form.append('bookId', uploadedBook.id);
    form.append(
      'file',
      new File([new Uint8Array(512).fill(9)], 'capa.webp', { type: 'image/webp' }),
    );
    const uploadRes = await app.request('/api/covers/upload', {
      method: 'POST',
      headers: { cookie },
      body: form,
    });
    expect(uploadRes.status).toBe(200);
    const uploadedUrl = ((await uploadRes.json()) as BookResponse).book.coverUrl!;
    expect(storage.has(uploadedUrl)).toBe(true);

    const deleteUploadedRes = await app.request(`/api/books/${uploadedBook.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteUploadedRes.status).toBe(200);
    expect(storage.has(uploadedUrl)).toBe(false);
    expect(storage.deletedUrls).toEqual([uploadedUrl]);

    const externalBook = await createSampleBook(app, cookie, {
      title: 'Livro com Capa Externa',
      coverUrl: 'https://books.googleusercontent.com/ext.jpg',
      coverSource: 'external',
    });
    const deleteExternalRes = await app.request(`/api/books/${externalBook.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteExternalRes.status).toBe(200);
    expect(storage.deletedUrls).toEqual([uploadedUrl]);
  });

  it('PATCH /api/books/:id remove o blob anterior quando uma capa enviada é substituída por capa externa', async () => {
    const storage = new InMemoryCoverStorage();
    const { app, cookie } = await setupAuthenticated({ coverStorage: storage });
    const book = await createSampleBook(app, cookie);

    const form = new FormData();
    form.append('bookId', book.id);
    form.append(
      'file',
      new File([new Uint8Array(512).fill(4)], 'capa.webp', { type: 'image/webp' }),
    );
    const uploadRes = await app.request('/api/covers/upload', {
      method: 'POST',
      headers: { cookie },
      body: form,
    });
    expect(uploadRes.status).toBe(200);
    const uploadedUrl = ((await uploadRes.json()) as BookResponse).book.coverUrl!;
    expect(storage.has(uploadedUrl)).toBe(true);

    const patchRes = await app.request(`/api/books/${book.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        coverUrl: 'https://covers.openlibrary.org/b/id/777-L.jpg',
        coverSource: 'external',
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = ((await patchRes.json()) as BookResponse).book;
    expect(patched.coverSource).toBe('external');
    expect(patched.coverUrl).toBe('https://covers.openlibrary.org/b/id/777-L.jpg');
    expect(storage.has(uploadedUrl)).toBe(false);
    expect(storage.deletedUrls).toContain(uploadedUrl);
  });
});
