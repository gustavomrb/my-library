import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import { readServerEnv } from '@server/env.js';
import { createHttpBookMetadataClient } from '@server/metadata/http-client.js';
import {
  HardcoverUnavailableError,
  type BookMetadataClient,
  type RawExternalBook,
  type RawExternalWorkWithEditions,
} from '@server/metadata/types.js';
import type { Book } from '@shared/books.js';
import {
  findExistingLibraryBook,
  type BookIsbnResponse,
  type BookSearchResponse,
  type BookWorkEditionsResponse,
} from '@shared/metadata.js';
import type { Shelf } from '@shared/shelves.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

function createFakeClient(overrides: Partial<BookMetadataClient> = {}): BookMetadataClient {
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

describe('API de busca externa de metadados e enriquecimento', () => {
  const handles: TestDatabaseHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        await handle.close();
      }
    }
  });

  async function setupAuthenticated(bookMetadataClient: BookMetadataClient) {
    const handle = await createTestDatabase();
    handles.push(handle);
    const app = createApp({ db: handle.db, env: TEST_ENV, bookMetadataClient });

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

  it('GET /api/books/search exige autenticação, prioriza pt por padrão, alterna para all, normaliza Gêneros PT-BR e captura média externa', async () => {
    const googlePtBook: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-duna-pt',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '978-85-7657-313-5',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: '<p>Uma jornada épica no planeta <b>Arrakis</b>.</p>',
      rawCategories: ['Fiction / Science Fiction / Space Opera', 'Fiction / Classics'],
      coverUrl: 'http://books.google.com/books/content?id=gb-duna-pt&printsec=frontcover&edge=curl',
      externalRating: 4.7,
      externalRatingsCount: 3420,
    };

    const googleEnBook: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-dune-en',
      title: 'Dune',
      authors: ['Frank Herbert'],
      isbn: '9780441172719',
      language: 'en',
      publisher: 'Ace',
      publishedYear: 1990,
      totalPages: 896,
      synopsis: 'Set on the desert planet Arrakis.',
      rawCategories: ['Science Fiction', 'Fantasy / Epic'],
      coverUrl: 'https://books.googleusercontent.com/dune-en.jpg',
      externalRating: 4.5,
      externalRatingsCount: 9100,
    };

    const client = createFakeClient({
      searchGoogleBooks: vi.fn(async (_query, lang) =>
        lang === 'pt' ? [googlePtBook] : [googlePtBook, googleEnBook],
      ),
    });

    const { app, cookie } = await setupAuthenticated(client);

    // Exige sessão válida
    const unauthRes = await app.request('/api/books/search?q=Duna');
    expect(unauthRes.status).toBe(401);

    // Valida termo obrigatório
    const emptyRes = await app.request('/api/books/search?q=%20%20', { headers: { cookie } });
    expect(emptyRes.status).toBe(400);

    // Padrão lang=pt
    const ptRes = await app.request('/api/books/search?q=Duna', { headers: { cookie } });
    expect(ptRes.status).toBe(200);
    expect(ptRes.headers.get('cache-control')).toBe('private, max-age=300');
    const ptBody = (await ptRes.json()) as BookSearchResponse;

    expect(client.searchGoogleBooks).toHaveBeenCalledWith('Duna', 'pt');
    expect(client.searchOpenLibrary).not.toHaveBeenCalled();
    expect(ptBody.lang).toBe('pt');
    expect(ptBody.providersUsed).toEqual(['google_books']);
    expect(ptBody.results).toHaveLength(1);
    expect(ptBody.results[0]?.work).toMatchObject({
      provider: 'google_books',
      title: 'Duna',
      authors: ['Frank Herbert'],
      synopsis: 'Uma jornada épica no planeta Arrakis.',
      genres: ['Ficção científica', 'Clássico'],
      externalRating: 4.7,
      externalRatingsCount: 3420,
      externalRatingSource: 'google_books',
      editionsCount: 1,
    });
    expect(ptBody.results[0]?.recommendedEdition).toMatchObject({
      title: 'Duna',
      isbn: '9788576573135',
      language: 'Português',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      coverUrl: 'https://books.google.com/books/content?id=gb-duna-pt&printsec=frontcover',
      isRecommended: true,
    });

    // Alternador lang=all
    const allRes = await app.request('/api/books/search?q=Duna&lang=all', { headers: { cookie } });
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as BookSearchResponse;
    expect(client.searchGoogleBooks).toHaveBeenCalledWith('Duna', 'all');
    expect(allBody.lang).toBe('all');
    expect(allBody.results).toHaveLength(2);
    expect(allBody.results[1]?.recommendedEdition.language).toBe('Inglês');
    expect(allBody.results[1]?.work.genres).toEqual(['Ficção científica', 'Fantasia']);
  });

  it('faz fallback para Open Library em GET /api/books/search quando Google Books falha ou retorna vazio, e retorna 502 quando todos falham', async () => {
    const openLibraryBook: RawExternalBook = {
      provider: 'open_library',
      externalId: '/works/OL20646910W',
      title: 'A Casa no Mar Cerúleo',
      authors: ['TJ Klune'],
      isbn: '9786555321456',
      language: 'por',
      publisher: 'Morro Branco',
      publishedYear: 2021,
      totalPages: 396,
      synopsis: null,
      rawCategories: [
        'Fantasy',
        'Love stories',
        'Protected DAISY',
        'In library',
        'New York Times bestseller',
      ],
      coverUrl: 'https://covers.openlibrary.org/b/id/10594765-L.jpg',
      externalRating: 4.567,
      externalRatingsCount: 2810,
    };

    const client = createFakeClient({
      searchHardcover: vi.fn(async (query) => {
        if (query === 'falha total') {
          throw new HardcoverUnavailableError('request_failed', 'Hardcover timeout');
        }
        return [];
      }),
      searchGoogleBooks: vi.fn(async (query) => {
        if (query === 'mar ceruleo') {
          throw new Error('Google Books 429');
        }
        if (query === 'falha total') {
          throw new Error('Google Books timeout');
        }
        return [];
      }),
      searchOpenLibrary: vi.fn(async (query) => {
        if (query === 'mar ceruleo' || query === 'sem no google') {
          return [openLibraryBook];
        }
        if (query === 'falha total') {
          throw new Error('Open Library 503');
        }
        return [];
      }),
    });

    const { app, cookie } = await setupAuthenticated(client);

    // 1. Google Books lança erro -> cai para Open Library e filtra ruídos de categorias
    const fallbackOnErrorRes = await app.request('/api/books/search?q=mar%20ceruleo', {
      headers: { cookie },
    });
    expect(fallbackOnErrorRes.status).toBe(200);
    const fallbackBody = (await fallbackOnErrorRes.json()) as BookSearchResponse;
    expect(fallbackBody.providersUsed).toEqual(['open_library']);
    expect(fallbackBody.results).toHaveLength(1);
    expect(fallbackBody.results[0]?.work).toMatchObject({
      provider: 'open_library',
      title: 'A Casa no Mar Cerúleo',
      genres: ['Fantasia', 'Romance'],
      externalRating: 4.57,
      externalRatingsCount: 2810,
    });
    expect(fallbackBody.results[0]?.recommendedEdition.language).toBe('Português');

    // 2. Google Books retorna vazio -> cai para Open Library
    const fallbackOnEmptyRes = await app.request('/api/books/search?q=sem%20no%20google', {
      headers: { cookie },
    });
    expect(fallbackOnEmptyRes.status).toBe(200);
    const fallbackEmptyBody = (await fallbackOnEmptyRes.json()) as BookSearchResponse;
    expect(fallbackEmptyBody.providersUsed).toEqual(['open_library']);
    expect(fallbackEmptyBody.results).toHaveLength(1);

    // 3. Todos os provedores falham -> 502 com mensagem calma
    const allFailRes = await app.request('/api/books/search?q=falha%20total', {
      headers: { cookie },
    });
    expect(allFailRes.status).toBe(502);
    const failBody = (await allFailRes.json()) as { error: string };
    expect(failBody.error).toContain('cadastrar manualmente');
  });

  it('filtra estritamente resultados em Português quando lang=pt, inclusive acionando fallback se Google Books só trouxer outros idiomas', async () => {
    const makeRaw = (
      overrides: Partial<RawExternalBook> & Pick<RawExternalBook, 'externalId' | 'title'>,
    ): RawExternalBook => ({
      provider: 'google_books',
      authors: ['Autor Teste'],
      isbn: null,
      language: 'pt-BR',
      publisher: null,
      publishedYear: 2020,
      totalPages: 200,
      synopsis: null,
      rawCategories: [],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
      ...overrides,
    });

    const mixedGoogleItems: RawExternalBook[] = [
      makeRaw({ externalId: 'gb-nl', title: 'Harry Potter en de Gevangene', language: 'nl' }),
      makeRaw({ externalId: 'gb-en', title: 'Harry Potter and the Deathly Hallows', language: 'en' }),
      makeRaw({ externalId: 'gb-pt1', title: 'Harry Potter e a Pedra Filosofal', language: 'pt-BR' }),
      makeRaw({ externalId: 'gb-null', title: 'Harry Potter Sem Idioma', language: null }),
      makeRaw({ externalId: 'gb-pt2', title: 'Harry Potter e a Câmara Secreta', language: 'pt' }),
      ...Array.from({ length: 10 }, (_, idx) =>
        makeRaw({
          externalId: `gb-pt-extra-${idx}`,
          title: `Edição PT Extra ${idx + 1}`,
          language: 'pt-BR',
        }),
      ),
    ];

    const onlyForeignGoogleItems: RawExternalBook[] = [
      makeRaw({ externalId: 'gb-only-en', title: 'Atomic Habits', language: 'en' }),
      makeRaw({ externalId: 'gb-only-ta', title: 'Atomic Habits (Tamil)', language: 'ta' }),
    ];

    const mixedOpenLibraryItems: RawExternalBook[] = [
      makeRaw({
        provider: 'open_library',
        externalId: '/works/OL-EN',
        title: 'Atomic Habits',
        language: 'eng',
      }),
      makeRaw({
        provider: 'open_library',
        externalId: '/works/OL-PT',
        title: 'Hábitos Atômicos',
        language: 'por',
      }),
    ];

    const client = createFakeClient({
      searchHardcover: vi.fn(async (query) => {
        if (query === 'falha total') {
          throw new HardcoverUnavailableError('request_failed', 'Hardcover timeout');
        }
        return [];
      }),
      searchGoogleBooks: vi.fn(async (query) => {
        if (query === 'Harry Potter') return mixedGoogleItems;
        if (query === 'Atomic Habits') return onlyForeignGoogleItems;
        return [];
      }),
      searchOpenLibrary: vi.fn(async (query) => {
        if (query === 'Atomic Habits') return mixedOpenLibraryItems;
        return [];
      }),
    });

    const { app, cookie } = await setupAuthenticated(client);

    // 1. Google Books devolve idiomas misturados com lang=pt -> só passa Português, limitado a 10
    const mixedRes = await app.request('/api/books/search?q=Harry%20Potter&lang=pt', {
      headers: { cookie },
    });
    expect(mixedRes.status).toBe(200);
    const mixedBody = (await mixedRes.json()) as BookSearchResponse;
    expect(mixedBody.providersUsed).toEqual(['google_books']);
    expect(mixedBody.results).toHaveLength(10);
    expect(
      mixedBody.results.every((entry) => entry.recommendedEdition.language === 'Português'),
    ).toBe(true);
    expect(mixedBody.results.map((entry) => entry.work.title).slice(0, 2)).toEqual([
      'Harry Potter e a Pedra Filosofal',
      'Harry Potter e a Câmara Secreta',
    ]);

    // 2. Google Books só devolve livros estrangeiros -> faz fallback para Open Library e filtra para Português
    const fallbackRes = await app.request('/api/books/search?q=Atomic%20Habits&lang=pt', {
      headers: { cookie },
    });
    expect(fallbackRes.status).toBe(200);
    const fallbackBody = (await fallbackRes.json()) as BookSearchResponse;
    expect(client.searchOpenLibrary).toHaveBeenCalledWith('Atomic Habits', 'pt');
    expect(fallbackBody.providersUsed).toEqual(['open_library']);
    expect(fallbackBody.results).toHaveLength(1);
    expect(fallbackBody.results[0]?.work.title).toBe('Hábitos Atômicos');
    expect(fallbackBody.results[0]?.recommendedEdition.language).toBe('Português');

    // 3. Com lang=all, resultados de outros idiomas continuam sendo retornados
    const allRes = await app.request('/api/books/search?q=Atomic%20Habits&lang=all', {
      headers: { cookie },
    });
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as BookSearchResponse;
    expect(allBody.providersUsed).toEqual(['google_books']);
    expect(allBody.results.map((entry) => entry.work.title)).toEqual([
      'Atomic Habits',
      'Atomic Habits (Tamil)',
    ]);
  });

  it('GET /api/books/isbn/:isbn executa cascata Google Books -> BrasilAPI (apenas 97885/97865) -> Open Library e mescla lacunas', async () => {
    const brasilApiRecord: RawExternalBook = {
      provider: 'brasilapi',
      externalId: 'cbl-9788535914849',
      title: 'Vidas Secas',
      authors: ['Graciliano Ramos'],
      isbn: '9788535914849',
      language: 'Português',
      publisher: 'Record',
      publishedYear: 2019,
      totalPages: 176,
      synopsis: 'A travessia de Fabiano e sua família pelo sertão nordestino.',
      rawCategories: ['Literatura brasileira', 'Clássicos'],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    };

    const openLibraryEnrichmentForBr: RawExternalBook = {
      provider: 'open_library',
      externalId: '/works/OL111W',
      title: 'Barren Lives',
      authors: ['Graciliano Ramos'],
      isbn: '9788535914849',
      language: 'por',
      publisher: 'Record',
      publishedYear: 1938,
      totalPages: null,
      synopsis: null,
      rawCategories: ['Classics'],
      coverUrl: 'https://covers.openlibrary.org/b/id/777-L.jpg',
      externalRating: 4.4,
      externalRatingsCount: 820,
    };

    const googlePartial65: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-9786580309313',
      title: 'Torto Arado',
      authors: ['Itamar Vieira Junior'],
      isbn: '9786580309313',
      language: 'pt',
      publisher: null,
      publishedYear: null,
      totalPages: null,
      synopsis: null,
      rawCategories: [],
      coverUrl: 'https://books.googleusercontent.com/torto-arado.jpg',
      externalRating: 4.8,
      externalRatingsCount: 1950,
    };

    const brasilApi65: RawExternalBook = {
      provider: 'brasilapi',
      externalId: 'cbl-9786580309313',
      title: 'Torto Arado',
      authors: ['Itamar Vieira Junior'],
      isbn: '9786580309313',
      language: 'Português',
      publisher: 'Todavia',
      publishedYear: 2019,
      totalPages: 264,
      synopsis: 'Nas profundezas do sertão baiano, as irmãs Bibiana e Belonísia encontram uma faca.',
      rawCategories: ['Ficção brasileira'],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    };

    const openLibraryForeign: RawExternalBook = {
      provider: 'open_library',
      externalId: '/works/OL999W',
      title: 'Pachinko',
      authors: ['Min Jin Lee'],
      isbn: '9781455563920',
      language: 'eng',
      publisher: 'Grand Central Publishing',
      publishedYear: 2017,
      totalPages: 490,
      synopsis: null,
      rawCategories: ['Historical fiction', 'Family saga'],
      coverUrl: 'https://covers.openlibrary.org/b/id/888-L.jpg',
      externalRating: 4.3,
      externalRatingsCount: 4100,
    };

    const lookupBrasilApiByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9788535914849') return brasilApiRecord;
      if (isbn === '9786580309313') return brasilApi65;
      return null;
    });

    const client = createFakeClient({
      lookupGoogleBooksByIsbn: vi.fn(async (isbn: string): Promise<RawExternalBook | null> => {
        if (isbn === '9786580309313') return googlePartial65;
        return null;
      }),
      lookupBrasilApiByIsbn,
      lookupOpenLibraryByIsbn: vi.fn(async (isbn: string) => {
        if (isbn === '9788535914849') return openLibraryEnrichmentForBr;
        if (isbn === '9781455563920') return openLibraryForeign;
        return null;
      }),
    });

    const { app, cookie } = await setupAuthenticated(client);

    // ISBN inválido -> 400
    const badRes = await app.request('/api/books/isbn/123', { headers: { cookie } });
    expect(badRes.status).toBe(400);

    // 1. ISBN brasileiro 97885: BrasilAPI (CBL) responde -> para sem chamar Open Library nem mesclar
    const brRes = await app.request('/api/books/isbn/978-85-359-1484-9', {
      headers: { cookie },
    });
    expect(brRes.status).toBe(200);
    expect(brRes.headers.get('cache-control')).toBe('private, max-age=300');
    const brBody = (await brRes.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9788535914849');
    expect(brBody.isbn).toBe('9788535914849');
    expect(brBody.providersUsed).toEqual(['brasilapi']);
    expect(brBody.work).toMatchObject({
      title: 'Vidas Secas',
      authors: ['Graciliano Ramos'],
      genres: ['Ficção literária', 'Clássico'],
      externalRating: null,
      externalRatingSource: null,
    });
    expect(brBody.editions[0]).toMatchObject({
      publisher: 'Record',
      publishedYear: 2019,
      totalPages: 176,
      coverUrl: null,
      matchesIsbn: true,
    });

    // 2. ISBN brasileiro 97865: BrasilAPI (CBL) responde -> para sem mesclar com Google Books
    const br65Res = await app.request('/api/books/isbn/9786580309313', {
      headers: { cookie },
    });
    expect(br65Res.status).toBe(200);
    const br65Body = (await br65Res.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9786580309313');
    expect(br65Body.providersUsed).toEqual(['brasilapi']);
    expect(br65Body.work).toMatchObject({
      title: 'Torto Arado',
      genres: ['Ficção literária'],
      externalRating: null,
    });
    expect(br65Body.editions[0]).toMatchObject({
      publisher: 'Todavia',
      publishedYear: 2019,
      totalPages: 264,
      coverUrl: null,
      matchesIsbn: true,
    });

    // 3. ISBN estrangeiro (97814...): NÃO aciona BrasilAPI, cai direto para Open Library
    lookupBrasilApiByIsbn.mockClear();
    const foreignRes = await app.request('/api/books/isbn/9781455563920', {
      headers: { cookie },
    });
    expect(foreignRes.status).toBe(200);
    const foreignBody = (await foreignRes.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(foreignBody.providersUsed).toEqual(['open_library']);
    expect(foreignBody.effectiveLang).toBe('all');
    expect(foreignBody.work).toMatchObject({
      title: 'Pachinko',
      genres: ['Ficção histórica', 'Ficção literária'],
      externalRating: 4.3,
      externalRatingsCount: 4100,
    });
    expect(foreignBody.editions[0]).toMatchObject({
      language: 'Inglês',
      matchesIsbn: true,
    });

    // 4. GET /api/books/search é estritamente busca textual (não delega para ISBN)
    const searchByIsbnRes = await app.request('/api/books/search?q=978-85-359-1484-9', {
      headers: { cookie },
    });
    expect(searchByIsbnRes.status).toBe(200);
    const searchByIsbnBody = (await searchByIsbnRes.json()) as BookSearchResponse;
    expect(searchByIsbnBody.providersUsed).not.toContain('brasilapi');

    // 5. Nenhum provedor encontra -> 200 com work: null, editions: [], matchedEditionId: null
    const notFoundRes = await app.request('/api/books/isbn/9780000000000', {
      headers: { cookie },
    });
    expect(notFoundRes.status).toBe(200);
    const notFoundBody = (await notFoundRes.json()) as BookIsbnResponse;
    expect(notFoundBody.work).toBeNull();
    expect(notFoundBody.editions).toEqual([]);
    expect(notFoundBody.matchedEditionId).toBeNull();
    expect(notFoundBody.providersUsed).toEqual([]);
  });

  it('persiste média externa e capa em POST /api/books e enriquece Livro existente via PATCH sem perder dados pessoais', async () => {
    const client = createFakeClient();
    const { app, cookie } = await setupAuthenticated(client);

    // Cria Prateleira para confirmar preservação de vínculos
    const shelfRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'Favoritos BR' }),
    });
    const { shelf } = (await shelfRes.json()) as { shelf: Shelf };

    // 1. Cadastro vindo de busca externa com capa + média externa
    const createExternalRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        coverUrl: 'https://books.googleusercontent.com/duna.jpg',
        coverSource: 'external',
        externalRating: 4.7,
        externalRatingsCount: 3420,
        genres: ['Ficção científica', 'Clássico'],
      }),
    });
    expect(createExternalRes.status).toBe(201);
    const { book: createdExternal } = (await createExternalRes.json()) as { book: Book };
    expect(createdExternal.coverUrl).toBe('https://books.googleusercontent.com/duna.jpg');
    expect(createdExternal.coverSource).toBe('external');
    expect(createdExternal.externalRating).toBe(4.7);
    expect(createdExternal.externalRatingsCount).toBe(3420);

    // 2. Livro manual com dados pessoais preenchidos (Lendo, 50%, Avaliação, Favorito, Prateleira)
    const manualRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Quarto de Despejo',
        authors: ['Carolina Maria de Jesus'],
        ownershipStatus: 'no_acervo',
        readingStatus: 'lendo',
        progressPercent: 50,
        ratingHalfStars: 10,
        impressionText: 'Leitura indispensável e emocionante.',
        isFavorite: true,
        genres: ['Diário Pessoal'],
        shelfIds: [shelf.id],
      }),
    });
    expect(manualRes.status).toBe(201);
    const { book: manualBook } = (await manualRes.json()) as { book: Book };
    expect(manualBook.coverSource).toBe('typographic');
    expect(manualBook.totalPages).toBeNull();
    expect(manualBook.externalRating).toBeNull();

    // 3. Enriquecimento via PATCH aplica capa, sinopse, totalPages, Gêneros e média externa sem perder dados pessoais
    const enrichRes = await app.request(`/api/books/${manualBook.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        coverUrl: 'https://books.googleusercontent.com/quarto-de-despejo.jpg',
        coverSource: 'external',
        synopsis: 'O cotidiano na favela do Canindé registrado nos cadernos de Carolina.',
        totalPages: 200,
        genres: ['Diário Pessoal', 'Biografia e Memórias', 'História'],
        externalRating: 4.85,
        externalRatingsCount: 2450,
        isbn: '9788508171279',
        publisher: 'Ática',
        publishedYear: 2014,
        language: 'Português',
      }),
    });
    expect(enrichRes.status).toBe(200);
    const { book: enriched } = (await enrichRes.json()) as { book: Book };
    expect(enriched).toMatchObject({
      title: 'Quarto de Despejo',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      progressPercent: 50,
      currentPage: 100, // recalculado automaticamente a partir de 50% de 200 páginas
      ratingHalfStars: 10,
      impressionText: 'Leitura indispensável e emocionante.',
      isFavorite: true,
      coverUrl: 'https://books.googleusercontent.com/quarto-de-despejo.jpg',
      coverSource: 'external',
      synopsis: 'O cotidiano na favela do Canindé registrado nos cadernos de Carolina.',
      totalPages: 200,
      genres: ['Diário Pessoal', 'Biografia e Memórias', 'História'],
      externalRating: 4.85,
      externalRatingsCount: 2450,
      isbn: '9788508171279',
      publisher: 'Ática',
      publishedYear: 2014,
      language: 'Português',
    });

    // Vínculo com Prateleira intacto no bootstrap
    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrap = (await bootstrapRes.json()) as { bookShelves: { bookId: string; shelfId: string }[] };
    expect(bootstrap.bookShelves).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ bookId: manualBook.id, shelfId: shelf.id }),
      ]),
    );
  });

  it('persiste, valida e mantém invariante de externalRatingSource (incluindo hardcover) em POST e PATCH /api/books', async () => {
    const client = createFakeClient();
    const { app, cookie } = await setupAuthenticated(client);

    // 1. Rejeita fonte inválida
    const invalidSourceRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Livro Inválido',
        authors: ['Autor'],
        externalRating: 4.5,
        externalRatingSource: 'goodreads',
      }),
    });
    expect(invalidSourceRes.status).toBe(400);

    // 2. Aceita hardcover quando externalRating está presente
    const hardcoverRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Mistborn: O Império Final',
        authors: ['Brandon Sanderson'],
        externalRating: 4.65,
        externalRatingsCount: 12800,
        externalRatingSource: 'hardcover',
      }),
    });
    expect(hardcoverRes.status).toBe(201);
    const { book: hcBook } = (await hardcoverRes.json()) as { book: Book };
    expect(hcBook.externalRating).toBe(4.65);
    expect(hcBook.externalRatingsCount).toBe(12800);
    expect(hcBook.externalRatingSource).toBe('hardcover');

    // 3. Invariante: quando externalRating é null, externalRatingSource e externalRatingsCount são forçados para null
    const orphanSourceRes = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        title: 'Sem Média',
        authors: ['Autora'],
        externalRating: null,
        externalRatingsCount: 99,
        externalRatingSource: 'hardcover',
      }),
    });
    expect(orphanSourceRes.status).toBe(201);
    const { book: orphanBook } = (await orphanSourceRes.json()) as { book: Book };
    expect(orphanBook.externalRating).toBeNull();
    expect(orphanBook.externalRatingsCount).toBeNull();
    expect(orphanBook.externalRatingSource).toBeNull();

    // 4. PATCH atualiza fonte junto com média e limpa fonte/contagem ao zerar externalRating
    const patchUpdateRes = await app.request(`/api/books/${hcBook.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        externalRating: 4.2,
        externalRatingsCount: 510,
        externalRatingSource: 'open_library',
      }),
    });
    expect(patchUpdateRes.status).toBe(200);
    const { book: updatedHc } = (await patchUpdateRes.json()) as { book: Book };
    expect(updatedHc.externalRating).toBe(4.2);
    expect(updatedHc.externalRatingsCount).toBe(510);
    expect(updatedHc.externalRatingSource).toBe('open_library');

    // 4b. PATCH que altera externalRating sem informar externalRatingSource limpa a fonte anterior (evita fonte obsoleta)
    const patchPartialRatingRes = await app.request(`/api/books/${hcBook.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        externalRating: 4.9,
      }),
    });
    expect(patchPartialRatingRes.status).toBe(200);
    const { book: partialRatingHc } = (await patchPartialRatingRes.json()) as { book: Book };
    expect(partialRatingHc.externalRating).toBe(4.9);
    expect(partialRatingHc.externalRatingSource).toBeNull();

    const patchClearRes = await app.request(`/api/books/${hcBook.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        externalRating: null,
      }),
    });
    expect(patchClearRes.status).toBe(200);
    const { book: clearedHc } = (await patchClearRes.json()) as { book: Book };
    expect(clearedHc.externalRating).toBeNull();
    expect(clearedHc.externalRatingsCount).toBeNull();
    expect(clearedHc.externalRatingSource).toBeNull();
  });

  it('cliente HTTP real monta URLs corretas para Google Books (langRestrict/key), BrasilAPI (?providers=cbl) e Open Library', async () => {
    const requestedUrls: string[] = [];
    const fakeFetch: typeof fetch = vi.fn(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);

      if (url.includes('googleapis.com/books/v1/volumes')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'vol-1',
                volumeInfo: {
                  title: 'A Hora da Estrela',
                  authors: ['Clarice Lispector'],
                  publisher: 'Rocco',
                  publishedDate: '1998-05-10',
                  pageCount: 88,
                  categories: ['Fiction / Literary'],
                  averageRating: 4.6,
                  ratingsCount: 1200,
                  language: 'pt',
                  industryIdentifiers: [{ type: 'ISBN_13', identifier: '9788532508126' }],
                  imageLinks: { thumbnail: 'http://books.google.com/thumb.jpg' },
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.includes('brasilapi.com.br/api/isbn/v1/9788532508126')) {
        return new Response(
          JSON.stringify({
            isbn: '9788532508126',
            title: 'A Hora da Estrela',
            authors: ['Clarice Lispector'],
            publisher: 'Rocco',
            year: 1998,
            page_count: 88,
            subjects: ['Literatura brasileira'],
            cover_url: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.includes('brasilapi.com.br/api/isbn/v1/9788500000000')) {
        return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
      }

      if (url.includes('openlibrary.org/search.json')) {
        return new Response(
          JSON.stringify({
            docs: [
              {
                key: '/works/OL1W',
                title: 'Pachinko',
                author_name: ['Min Jin Lee'],
                isbn: ['9781455563920'],
                language: ['por'],
                publisher: ['Intrínseca'],
                first_publish_year: 2017,
                number_of_pages_median: 528,
                subject: ['Historical fiction'],
                cover_i: 123456,
                ratings_average: 4.5,
                ratings_count: 900,
              },
              {
                key: '/works/OL2W',
                title: 'Sem Capa Confirmada',
                author_name: ['Autora Exemplo'],
                isbn: ['9781455563999'],
                language: ['por'],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response('{}', { status: 404 });
    });

    const httpClient = createHttpBookMetadataClient({
      googleBooksApiKey: 'test-api-key',
      fetchImpl: fakeFetch,
    });

    const gbPt = await httpClient.searchGoogleBooks('Clarice', 'pt');
    expect(gbPt).toHaveLength(1);
    expect(gbPt[0]?.isbn).toBe('9788532508126');
    expect(requestedUrls[0]).toContain('langRestrict=pt');
    expect(requestedUrls[0]).toContain('maxResults=40');
    expect(requestedUrls[0]).toContain('key=test-api-key');

    await httpClient.searchGoogleBooks('Clarice', 'all');
    expect(requestedUrls[1]).not.toContain('langRestrict=');
    expect(requestedUrls[1]).toContain('maxResults=10');

    const cblHit = await httpClient.lookupBrasilApiByIsbn('9788532508126');
    expect(cblHit?.title).toBe('A Hora da Estrela');
    expect(requestedUrls[2]).toBe(
      'https://brasilapi.com.br/api/isbn/v1/9788532508126?providers=cbl',
    );

    const cblMiss = await httpClient.lookupBrasilApiByIsbn('9788500000000');
    expect(cblMiss).toBeNull();

    const olResults = await httpClient.searchOpenLibrary('Pachinko', 'pt');
    expect(olResults).toHaveLength(2);
    expect(olResults[0]?.coverUrl).toBe('https://covers.openlibrary.org/b/id/123456-L.jpg');
    expect(olResults[1]?.coverUrl).toBeNull();
    expect(requestedUrls[4]).toContain('lang=pt');
    expect(new URL(requestedUrls[4]!).searchParams.get('q')).toBe('Pachinko language:por');

    await httpClient.searchOpenLibrary('Pachinko', 'all');
    expect(requestedUrls[5]).not.toContain('lang=');
    expect(new URL(requestedUrls[5]!).searchParams.get('q')).toBe('Pachinko');

    // Detecção de duplicata: casa por ISBN ou título+Autor, sem falso positivo em homônimos de Autores distintos
    const librarySample: Book[] = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        title: 'A Tempestade',
        authors: ['William Shakespeare'],
        isbn: '9788525406262',
        language: 'Português',
        publisher: null,
        publishedYear: null,
        totalPages: null,
        synopsis: null,
        formats: [],
        genres: [],
        seriesId: null,
        seriesVolume: null,
        coverUrl: null,
        coverSource: 'typographic',
        externalRating: null,
        externalRatingsCount: null,
        externalRatingSource: null,
        ownershipStatus: 'no_acervo',
        readingStatus: 'nao_iniciado',
        currentPage: null,
        progressPercent: 0,
        startedAt: null,
        finishedAt: null,
        ratingHalfStars: null,
        impressionText: null,
        isFavorite: false,
        abandonmentReason: null,
        abandonmentNote: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    expect(
      findExistingLibraryBook(
        { title: 'A Tempestade', authors: ['Outro Autor'], isbn: null },
        librarySample,
      ),
    ).toBeNull();
    expect(
      findExistingLibraryBook(
        { title: 'A Tempestade', authors: ['William Shakespeare'], isbn: null },
        librarySample,
      )?.id,
    ).toBe('00000000-0000-4000-8000-000000000001');
    expect(
      findExistingLibraryBook(
        { title: 'The Tempest', authors: ['W. Shakespeare'], isbn: '978-85-254-0626-2' },
        librarySample,
      )?.id,
    ).toBe('00000000-0000-4000-8000-000000000001');
  });

  it('readServerEnv lê HARDCOVER_API_TOKEN apenas no servidor (trim e undefined quando vazio)', () => {
    const base = {
      DATABASE_URL: 'postgresql://localhost/test',
      ALLOWED_EMAIL: 'leitora@exemplo.com',
      BETTER_AUTH_SECRET: 'segredo-com-mais-de-32-caracteres-para-teste',
    };

    const withToken = readServerEnv({ ...base, HARDCOVER_API_TOKEN: '  hc-token-123  ' });
    expect(withToken.hardcoverApiToken).toBe('hc-token-123');

    const withoutToken = readServerEnv({ ...base, HARDCOVER_API_TOKEN: '   ' });
    expect(withoutToken.hardcoverApiToken).toBeUndefined();
  });

  it('adaptador HTTP da Hardcover envia Authorization, seleciona edição PT-BR vs padrão preservando Média externa da obra e trata ISBN, token ausente, 429 e erros HTTP/GraphQL', async () => {
    const calls: Array<{ url: string; method?: string; headers: Headers; body: string }> = [];

    const fakeFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : '';
      calls.push({ url, method: init?.method, headers, body });

      const parsed = JSON.parse(body) as { query?: string; variables?: Record<string, unknown> };

      if (parsed.query?.includes('search(')) {
        const q = String(parsed.variables?.query ?? '');
        if (q === 'rate-limit') {
          return new Response('Too Many Requests', { status: 429 });
        }
        if (q === 'http-500') {
          return new Response('Internal Server Error', { status: 500 });
        }
        if (q === 'graphql-error') {
          return new Response(JSON.stringify({ errors: [{ message: 'Invalid query' }] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (q === 'empty') {
          return new Response(JSON.stringify({ data: { search: { ids: [] } } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }

        return new Response(
          JSON.stringify({
            data: {
              search: {
                ids: ['200', '100'],
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (parsed.query?.includes('books(')) {
        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 100,
                  title: 'Dune',
                  description: 'Desert planet Arrakis epic.',
                  release_date: '1965-08-01',
                  pages: 412,
                  rating: 4.55,
                  ratings_count: 18420,
                  cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  cached_tags: { Genre: [{ tag: 'Science Fiction' }, { tag: 'Classics' }] },
                  default_physical_edition_id: 1001,
                  default_cover_edition_id: 1001,
                  editions: [
                    {
                      id: 1001,
                      title: 'Dune (English)',
                      isbn_13: '9780441172719',
                      isbn_10: null,
                      pages: 896,
                      release_date: '1990-09-01',
                      cached_image: { url: 'https://assets.hardcover.app/dune-en.jpg' },
                      publisher: { name: 'Ace' },
                      language: { code2: 'en', code3: 'eng', language: 'English' },
                    },
                    {
                      id: 1002,
                      title: 'Duna',
                      isbn_13: '9788576573135',
                      isbn_10: null,
                      pages: 680,
                      release_date: '2017-03-10',
                      cached_image: { url: 'https://assets.hardcover.app/duna-pt.jpg' },
                      publisher: { name: 'Aleph' },
                      language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    },
                  ],
                },
                {
                  id: 200,
                  title: 'Project Hail Mary',
                  description: 'Ryland Grace wakes up alone.',
                  release_date: '2021-05-04',
                  pages: 496,
                  rating: 4.72,
                  ratings_count: 25100,
                  cached_image: { url: 'https://assets.hardcover.app/phm-en.jpg' },
                  cached_contributors: [{ author: { name: 'Andy Weir' } }],
                  cached_tags: { Genre: [{ tag: 'Science Fiction' }] },
                  default_physical_edition_id: 2001,
                  default_cover_edition_id: 2001,
                  editions: [
                    {
                      id: 2001,
                      title: 'Project Hail Mary',
                      isbn_13: '9780593135204',
                      isbn_10: null,
                      pages: 496,
                      release_date: '2021-05-04',
                      cached_image: { url: 'https://assets.hardcover.app/phm-en.jpg' },
                      publisher: { name: 'Ballantine Books' },
                      language: { code2: 'en', code3: 'eng', language: 'English' },
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (parsed.query?.includes('editions(')) {
        const isbn = String(parsed.variables?.isbn ?? '');
        if (isbn === '9788576573135') {
          return new Response(
            JSON.stringify({
              data: {
                editions: [
                  {
                    id: 1002,
                    title: 'Duna',
                    isbn_13: '9788576573135',
                    isbn_10: null,
                    pages: 680,
                    release_date: '2017-03-10',
                    cached_image: { url: 'https://assets.hardcover.app/duna-pt.jpg' },
                    publisher: { name: 'Aleph' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    book: {
                      id: 100,
                      title: 'Dune',
                      description: null,
                      release_date: '1965-08-01',
                      pages: 412,
                      rating: 4.55,
                      ratings_count: 18420,
                      cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                      cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                      cached_tags: { Genre: [{ tag: 'Science Fiction' }] },
                    },
                  },
                ],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ data: { editions: [] } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response('{}', { status: 404 });
    });

    // 1. Sem token: lança HardcoverUnavailableError('missing_token') sem chamar fetch
    const noTokenClient = createHttpBookMetadataClient({ fetchImpl: fakeFetch });
    await expect(noTokenClient.searchHardcover('Duna', 'pt')).rejects.toMatchObject({
      name: 'HardcoverUnavailableError',
      reason: 'missing_token',
    });
    await expect(noTokenClient.lookupHardcoverByIsbn('9788576573135')).rejects.toMatchObject({
      name: 'HardcoverUnavailableError',
      reason: 'missing_token',
    });
    expect(calls).toHaveLength(0);

    // 2. Com token (normalizando prefixo Bearer duplicado)
    const client = createHttpBookMetadataClient({
      hardcoverApiToken: 'Bearer meu-token-secreto',
      fetchImpl: fakeFetch,
    });

    // lang='pt': prioriza edição PT-BR de Duna mantendo Média externa da obra; obra sem edição PT mantém idioma en (filtrável)
    const ptResults = await client.searchHardcover('Duna', 'pt');
    expect(calls[0]?.url).toBe('https://api.hardcover.app/v1/graphql');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer meu-token-secreto');

    // Ordem da busca preservada (200 antes de 100), com edição PT-BR escolhida para 100
    expect(ptResults.map((b) => b.externalId)).toEqual(['200', '100']);
    const dunaPt = ptResults.find((b) => b.externalId === '100');
    expect(dunaPt).toMatchObject({
      provider: 'hardcover',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
      rawCategories: ['Science Fiction', 'Classics'],
    });

    // lang='all': usa edição padrão (English) mantendo Média externa da obra
    const allResults = await client.searchHardcover('Dune', 'all');
    const duneDefault = allResults.find((b) => b.externalId === '100');
    expect(duneDefault).toMatchObject({
      provider: 'hardcover',
      title: 'Dune (English)',
      isbn: '9780441172719',
      language: 'en',
      publisher: 'Ace',
      totalPages: 896,
      externalRating: 4.55,
      externalRatingsCount: 18420,
    });

    // Busca vazia retorna [] sem segunda query
    const emptyResults = await client.searchHardcover('empty', 'pt');
    expect(emptyResults).toEqual([]);

    // Lookup por ISBN retorna edição PT + Média externa da obra
    const isbnHit = await client.lookupHardcoverByIsbn('9788576573135');
    expect(isbnHit).toMatchObject({
      provider: 'hardcover',
      externalId: '100',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: null,
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
    });

    const isbnMiss = await client.lookupHardcoverByIsbn('9780000000000');
    expect(isbnMiss).toBeNull();

    // Erros: 429, HTTP 500 e GraphQL errors
    await expect(client.searchHardcover('rate-limit', 'pt')).rejects.toBeInstanceOf(
      HardcoverUnavailableError,
    );
    await expect(client.searchHardcover('rate-limit', 'pt')).rejects.toMatchObject({
      reason: 'rate_limited',
    });
    await expect(client.searchHardcover('http-500', 'pt')).rejects.toMatchObject({
      reason: 'request_failed',
    });
    await expect(client.searchHardcover('graphql-error', 'pt')).rejects.toMatchObject({
      reason: 'request_failed',
    });
  });

  it('adaptador HTTP da Hardcover busca capas de múltiplas edições priorizando PT-BR, com fallback para capa da obra e tratamento de token ausente/429/erro', async () => {
    const calls: Array<{ url: string; headers: Headers; body: string }> = [];

    const fakeFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : '';
      calls.push({ url, headers, body });

      const parsed = JSON.parse(body) as { query?: string; variables?: Record<string, unknown> };

      if (parsed.query?.includes('search(')) {
        const q = String(parsed.variables?.query ?? '');
        if (q === 'rate-limit') {
          return new Response('Too Many Requests', { status: 429 });
        }
        if (q === 'http-500') {
          return new Response('Internal Server Error', { status: 500 });
        }
        if (q === 'empty') {
          return new Response(JSON.stringify({ data: { search: { ids: [] } } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            data: {
              search: {
                ids: ['100', '200'],
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (parsed.query?.includes('books(')) {
        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 100,
                  title: 'Dune',
                  release_date: '1965-08-01',
                  cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  default_cover_edition_id: 1001,
                  editions: [
                    {
                      id: 1001,
                      title: 'Dune (English)',
                      isbn_13: '9780441172719',
                      release_date: '1990-09-01',
                      cached_image: { url: 'https://assets.hardcover.app/dune-en.jpg' },
                      language: { code2: 'en', code3: 'eng', language: 'English' },
                    },
                    {
                      id: 1002,
                      title: 'Duna (Aleph)',
                      isbn_13: '9788576573135',
                      release_date: '2017-03-10',
                      cached_image: { url: 'https://assets.hardcover.app/duna-pt-1.jpg' },
                      publisher: { name: 'Aleph' },
                      language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    },
                    {
                      id: 1003,
                      title: 'Duna (Edição Especial)',
                      isbn_13: '9788576574002',
                      release_date: '2021-10-01',
                      cached_image: { url: 'https://assets.hardcover.app/duna-pt-2.jpg' },
                      publisher: { name: 'Aleph' },
                      language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    },
                    {
                      id: 1004,
                      title: 'Duna (Sem Capa)',
                      release_date: '2010-01-01',
                      cached_image: null,
                      language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    },
                  ],
                },
                {
                  id: 200,
                  title: 'Dune Messiah',
                  release_date: '1969-10-15',
                  cached_image: { url: 'https://assets.hardcover.app/messiah-work.jpg' },
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  editions: [
                    {
                      id: 2001,
                      title: 'Messias de Duna (Sem Capa)',
                      release_date: '2017-08-01',
                      cached_image: null,
                      language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response('{}', { status: 404 });
    });

    const noTokenClient = createHttpBookMetadataClient({ fetchImpl: fakeFetch });
    await expect(noTokenClient.searchHardcoverCovers('Duna')).rejects.toMatchObject({
      name: 'HardcoverUnavailableError',
      reason: 'missing_token',
    });
    expect(calls).toHaveLength(0);

    const client = createHttpBookMetadataClient({
      hardcoverApiToken: 'token-capas',
      fetchImpl: fakeFetch,
    });

    const covers = await client.searchHardcoverCovers('Duna');
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer token-capas');

    // Edições em português vêm primeiro, depois edições em outros idiomas e fallback de capa da obra
    expect(covers.map((item) => item.coverUrl)).toEqual([
      'https://assets.hardcover.app/duna-pt-1.jpg',
      'https://assets.hardcover.app/duna-pt-2.jpg',
      'https://assets.hardcover.app/dune-en.jpg',
      'https://assets.hardcover.app/messiah-work.jpg',
    ]);
    expect(new Set(covers.map((item) => item.externalId)).size).toBe(4);
    expect(covers[0]).toMatchObject({
      provider: 'hardcover',
      title: 'Duna (Aleph)',
      authors: ['Frank Herbert'],
      language: 'pt',
      publishedYear: 2017,
    });

    expect(await client.searchHardcoverCovers('empty')).toEqual([]);
    await expect(client.searchHardcoverCovers('rate-limit')).rejects.toMatchObject({
      reason: 'rate_limited',
    });
    await expect(client.searchHardcoverCovers('http-500')).rejects.toMatchObject({
      reason: 'request_failed',
    });
  });

  it('GET /api/books/search consulta Hardcover primeiro sem chamar Google Books por item, e emite warning ao degradar por token ausente, 429 ou erro', async () => {
    const hardcoverDuna: RawExternalBook = {
      provider: 'hardcover',
      externalId: '100',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: null, // Mesmo sem sinopse PT, busca por texto NÃO dispara Google Books extra
      rawCategories: ['Science Fiction', 'Classics'],
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
    };

    const googleFallback: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-fallback',
      title: 'Torto Arado',
      authors: ['Itamar Vieira Junior'],
      isbn: '9786580309313',
      language: 'pt',
      publisher: 'Todavia',
      publishedYear: 2019,
      totalPages: 264,
      synopsis: 'No sertão baiano...',
      rawCategories: ['Ficção brasileira'],
      coverUrl: 'https://books.googleusercontent.com/torto.jpg',
      externalRating: 4.8,
      externalRatingsCount: 120,
    };

    const searchGoogleBooks = vi.fn(async () => [googleFallback]);
    const searchOpenLibrary = vi.fn(async () => []);

    const client = createFakeClient({
      searchHardcover: vi.fn(async (query) => {
        if (query === 'Duna') return [hardcoverDuna];
        if (query === 'sem-token') {
          throw new HardcoverUnavailableError('missing_token', 'Token ausente');
        }
        if (query === 'limite-429') {
          throw new HardcoverUnavailableError('rate_limited', 'HTTP 429');
        }
        if (query === 'erro-hc') {
          throw new HardcoverUnavailableError('request_failed', 'HTTP 502');
        }
        return [];
      }),
      searchGoogleBooks,
      searchOpenLibrary,
    });

    const { app, cookie } = await setupAuthenticated(client);

    // 1. Hardcover retorna resultado -> NÃO chama Google Books nem Open Library, sem warning
    const hcRes = await app.request('/api/books/search?q=Duna', { headers: { cookie } });
    expect(hcRes.status).toBe(200);
    const hcBody = (await hcRes.json()) as BookSearchResponse;
    expect(hcBody.providersUsed).toEqual(['hardcover']);
    expect(hcBody.warning).toBeUndefined();
    expect(hcBody.results).toHaveLength(1);
    expect(hcBody.results[0]?.work).toMatchObject({
      provider: 'hardcover',
      title: 'Duna',
      externalRating: 4.55,
      externalRatingsCount: 18420,
      externalRatingSource: 'hardcover',
    });
    expect(searchGoogleBooks).not.toHaveBeenCalled();
    expect(searchOpenLibrary).not.toHaveBeenCalled();

    // 2. Hardcover retorna 0 resultados -> fallback para Google Books SEM warning
    const emptyHcRes = await app.request('/api/books/search?q=Torto%20Arado', {
      headers: { cookie },
    });
    expect(emptyHcRes.status).toBe(200);
    const emptyHcBody = (await emptyHcRes.json()) as BookSearchResponse;
    expect(emptyHcBody.providersUsed).toEqual(['google_books']);
    expect(emptyHcBody.warning).toBeUndefined();
    expect(emptyHcBody.results[0]?.work.title).toBe('Torto Arado');

    // 3. Token ausente -> fallback + warning
    const noTokenRes = await app.request('/api/books/search?q=sem-token', {
      headers: { cookie },
    });
    expect(noTokenRes.status).toBe(200);
    const noTokenBody = (await noTokenRes.json()) as BookSearchResponse;
    expect(noTokenBody.providersUsed).toEqual(['google_books']);
    expect(noTokenBody.warning).toContain('Hardcover');

    // 4. Rate limit 429 -> fallback + warning
    const rateLimitRes = await app.request('/api/books/search?q=limite-429', {
      headers: { cookie },
    });
    expect(rateLimitRes.status).toBe(200);
    const rateLimitBody = (await rateLimitRes.json()) as BookSearchResponse;
    expect(rateLimitBody.providersUsed).toEqual(['google_books']);
    expect(rateLimitBody.warning).toContain('Hardcover');

    // 5. Erro HTTP/GraphQL -> fallback + warning
    const errRes = await app.request('/api/books/search?q=erro-hc', { headers: { cookie } });
    expect(errRes.status).toBe(200);
    const errBody = (await errRes.json()) as BookSearchResponse;
    expect(errBody.providersUsed).toEqual(['google_books']);
    expect(errBody.warning).toContain('Hardcover');
  });

  it('GET /api/books/isbn/:isbn consulta Hardcover primeiro, complementa campos faltantes com BrasilAPI (97885/97865) -> Google Books -> Open Library, preserva primeira Média externa pareada com fonte e emite warning em falha da Hardcover', async () => {
    const hcPartialBr: RawExternalBook = {
      provider: 'hardcover',
      externalId: '100',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: null,
      publishedYear: 2017,
      totalPages: null,
      synopsis: null,
      rawCategories: ['Science Fiction'],
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
      externalRating: 4.55,
      externalRatingsCount: 1, // Sem limite mínimo de votos
    };

    const brasilApiComplement: RawExternalBook = {
      provider: 'brasilapi',
      externalId: 'cbl-9788576573135',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'Português',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: 'Sinopse em português vinda da CBL.',
      rawCategories: ['Ficção científica'],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    };

    const hcNoRatingForeign: RawExternalBook = {
      provider: 'hardcover',
      externalId: '300',
      title: 'Foreign Novel',
      authors: ['Author X'],
      isbn: '9780141036144',
      language: 'en',
      publisher: 'Penguin',
      publishedYear: 2008,
      totalPages: 320,
      synopsis: 'Synopsis.',
      rawCategories: ['Classics'],
      coverUrl: 'https://assets.hardcover.app/foreign.jpg',
      externalRating: null,
      externalRatingsCount: null,
    };

    const googleRatingFallback: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-foreign',
      title: 'Foreign Novel',
      authors: ['Author X'],
      isbn: '9780141036144',
      language: 'en',
      publisher: 'Penguin',
      publishedYear: 2008,
      totalPages: 320,
      synopsis: 'Synopsis.',
      rawCategories: ['Classics'],
      coverUrl: null,
      externalRating: 4.1,
      externalRatingsCount: 2,
    };

    const lookupBrasilApiByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9788576573135') return brasilApiComplement;
      return null;
    });

    const client = createFakeClient({
      lookupHardcoverByIsbn: vi.fn(async (isbn: string) => {
        if (isbn === '9788576573135') return hcPartialBr;
        if (isbn === '9780141036144') return hcNoRatingForeign;
        if (isbn === '9786555321456') {
          throw new HardcoverUnavailableError('rate_limited', 'HTTP 429');
        }
        return null;
      }),
      lookupBrasilApiByIsbn,
      lookupGoogleBooksByIsbn: vi.fn(async (isbn: string): Promise<RawExternalBook | null> => {
        if (isbn === '9780141036144') return googleRatingFallback;
        if (isbn === '9786555321456') {
          return {
            provider: 'google_books',
            externalId: 'gb-65',
            title: 'A Casa no Mar Cerúleo',
            authors: ['TJ Klune'],
            isbn: '9786555321456',
            language: 'pt',
            publisher: 'Morro Branco',
            publishedYear: 2021,
            totalPages: 396,
            synopsis: 'Sinopse PT.',
            rawCategories: ['Fantasy'],
            coverUrl: 'https://books.googleusercontent.com/ceruleo.jpg',
            externalRating: 4.7,
            externalRatingsCount: 50,
          };
        }
        return null;
      }),
    });

    const { app, cookie } = await setupAuthenticated(client);

    // 1. ISBN brasileiro: Hardcover primária retorna imediatamente sem consultar BrasilAPI/Google/OL
    const brRes = await app.request('/api/books/isbn/9788576573135', { headers: { cookie } });
    expect(brRes.status).toBe(200);
    const brBody = (await brRes.json()) as BookIsbnResponse;
    expect(brBody.warning).toBeUndefined();
    expect(brBody.providersUsed).toEqual(['hardcover']);
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(brBody.work).toMatchObject({
      provider: 'hardcover',
      title: 'Duna',
      externalRating: 4.55,
      externalRatingsCount: 1,
      externalRatingSource: 'hardcover',
    });
    expect(brBody.editions[0]).toMatchObject({
      publisher: null,
      totalPages: null,
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
      matchesIsbn: true,
    });

    // 2. ISBN estrangeiro na Hardcover: retorna imediatamente sem consultar fallback e com effectiveLang='all'
    lookupBrasilApiByIsbn.mockClear();
    const foreignRes = await app.request('/api/books/isbn/9780141036144', { headers: { cookie } });
    expect(foreignRes.status).toBe(200);
    const foreignBody = (await foreignRes.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(foreignBody.providersUsed).toEqual(['hardcover']);
    expect(foreignBody.effectiveLang).toBe('all');
    expect(foreignBody.work?.externalRating).toBeNull();

    // 3. Hardcover com 429 no lookup por ISBN -> fallback sequencial para Google Books + warning
    const degradedIsbnRes = await app.request('/api/books/isbn/9786555321456', {
      headers: { cookie },
    });
    expect(degradedIsbnRes.status).toBe(200);
    const degradedIsbnBody = (await degradedIsbnRes.json()) as BookIsbnResponse;
    expect(degradedIsbnBody.warning).toContain('Hardcover');
    expect(degradedIsbnBody.work?.title).toBe('A Casa no Mar Cerúleo');
    expect(degradedIsbnBody.work?.externalRatingSource).toBe('google_books');
  });

  it('adaptador HTTP Hardcover divide detectHardcoverSeries em queries rasas (profundidade <= 3), pula search com externalWorkId e retorna externalProvider/externalWorkId nos volumes conhecidos', async () => {
    const queries: Array<{ query: string; variables: Record<string, unknown> }> = [];

    function maxGraphqlDepth(query: string): number {
      const stripped = query.replace(/#.*$/gm, '');
      let parenDepth = 0;
      let depth = 0;
      let maxDepth = 0;
      for (const ch of stripped) {
        if (ch === '(') parenDepth += 1;
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
        else if (parenDepth === 0) {
          if (ch === '{') {
            depth += 1;
            if (depth > maxDepth) maxDepth = depth;
          } else if (ch === '}') {
            depth = Math.max(0, depth - 1);
          }
        }
      }
      return Math.max(0, maxDepth - 1);
    }

    const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      const query = parsed.query ?? '';
      const variables = parsed.variables ?? {};
      queries.push({ query, variables });

      if (query.includes('HardcoverBookSeriesLinksByIds')) {
        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 100,
                  title: 'Dune',
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  book_series: [
                    {
                      position: 1,
                      featured: true,
                      compilation: false,
                      series: { id: 50, name: 'Crônicas de Duna' },
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (query.includes('HardcoverSeriesVolumesBySeriesId')) {
        return new Response(
          JSON.stringify({
            data: {
              book_series: [
                {
                  position: 1,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 100,
                    title: 'Dune',
                    rating: 4.55,
                    ratings_count: 18420,
                    cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                    cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                    default_physical_edition_id: 1001,
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                  },
                },
                {
                  position: 2,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 101,
                    title: 'Dune Messiah',
                    rating: 4.21,
                    ratings_count: 9120,
                    cached_image: { url: 'https://assets.hardcover.app/messiah-work.jpg' },
                    cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (query.includes('HardcoverSeriesVolumeEditions')) {
        return new Response(
          JSON.stringify({
            data: {
              ptEditions: [
                {
                  book_id: 100,
                  id: 1002,
                  title: 'Duna',
                  isbn_13: '9788576573135',
                  cached_image: { url: 'https://assets.hardcover.app/duna-pt.jpg' },
                  language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  country: { code2: 'br', code3: 'bra', name: 'Brazil' },
                },
                {
                  book_id: 101,
                  id: 1012,
                  title: 'Messias de Duna',
                  isbn_13: '9788576573142',
                  cached_image: { url: 'https://assets.hardcover.app/messias-pt.jpg' },
                  language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  country: { code2: 'br', code3: 'bra', name: 'Brazil' },
                },
              ],
              editions: [
                {
                  book_id: 100,
                  id: 1001,
                  title: 'Dune (English)',
                  isbn_13: '9780441172719',
                  cached_image: { url: 'https://assets.hardcover.app/dune-en.jpg' },
                  language: { code2: 'en', code3: 'eng', language: 'English' },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-shallow-series',
      fetchImpl: fakeFetch,
    });

    const detected = await client.detectHardcoverSeries({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'Português',
      externalWorkId: '100',
    });

    expect(queries.length).toBeGreaterThanOrEqual(2);
    expect(queries.some((entry) => entry.query.includes('search('))).toBe(false);
    expect(queries[0]?.query).toContain('HardcoverBookSeriesLinksByIds');
    expect(queries[0]?.variables).toEqual({ ids: [100] });

    for (const entry of queries) {
      expect(maxGraphqlDepth(entry.query)).toBeLessThanOrEqual(3);
    }

    expect(detected).toEqual({
      seriesName: 'Crônicas de Duna',
      volumeNumber: 1,
      knownVolumes: [
        {
          title: 'Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 1,
          isbn: '9788576573135',
          coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
          externalRating: 4.55,
          externalRatingsCount: 18420,
          externalProvider: 'hardcover',
          externalWorkId: '100',
        },
        {
          title: 'Messias de Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 2,
          isbn: '9788576573142',
          coverUrl: 'https://assets.hardcover.app/messias-pt.jpg',
          externalRating: 4.21,
          externalRatingsCount: 9120,
          externalProvider: 'hardcover',
          externalWorkId: '101',
        },
      ],
    });
  });

  it('adaptador HTTP Hardcover consulta book_series (detectHardcoverSeries), prioriza edições PT, preserva Média externa da obra, trata obras sem Série e erros/429/token ausente', async () => {
    const calls: Array<{ url: string; body: string; headers: Headers }> = [];

    const fakeFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const body = typeof init?.body === 'string' ? init.body : '';
      const headers = new Headers(init?.headers);
      calls.push({ url, body, headers });

      const parsed = JSON.parse(body) as { query?: string; variables?: Record<string, unknown> };

      if (parsed.query?.includes('search(')) {
        const q = String(parsed.variables?.query ?? '').toLowerCase();
        if (q.includes('rate-limit')) {
          return new Response('Too Many Requests', { status: 429 });
        }
        if (q.includes('graphql-error')) {
          return new Response(
            JSON.stringify({ errors: [{ message: 'Invalid field book_series' }] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (q.includes('sem serie')) {
          return new Response(JSON.stringify({ data: { search: { ids: [300] } } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ data: { search: { ids: [100] } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (parsed.query?.includes('HardcoverBookSeriesLinksByIds')) {
        const ids = (parsed.variables?.ids as number[]) ?? [];
        if (ids.includes(300)) {
          return new Response(
            JSON.stringify({
              data: {
                books: [
                  {
                    id: 300,
                    title: 'Livro Sem Série',
                    cached_contributors: [{ author: { name: 'Autora Única' } }],
                    book_series: [],
                  },
                ],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }

        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 100,
                  title: 'Dune',
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  book_series: [
                    {
                      position: 1,
                      featured: true,
                      compilation: false,
                      series: { id: 50, name: 'Dune' },
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (parsed.query?.includes('HardcoverSeriesVolumesBySeriesId')) {
        return new Response(
          JSON.stringify({
            data: {
              book_series: [
                {
                  position: 0.5,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 99,
                    title: 'Prelude to Dune',
                    rating: null,
                    ratings_count: null,
                    cached_image: { url: 'https://assets.hardcover.app/prelude.jpg' },
                    cached_contributors: [{ author: { name: 'Brian Herbert' } }],
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                  },
                },
                {
                  position: 1,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 100,
                    title: 'Dune',
                    rating: 4.55,
                    ratings_count: 18420,
                    cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                    cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                    default_physical_edition_id: 1001,
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                  },
                },
                {
                  position: 2,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 101,
                    title: 'Dune Messiah',
                    rating: 4.21,
                    ratings_count: 9120,
                    cached_image: { url: 'https://assets.hardcover.app/messiah-work.jpg' },
                    cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (parsed.query?.includes('HardcoverSeriesVolumeEditions')) {
        return new Response(
          JSON.stringify({
            data: {
              ptEditions: [
                {
                  book_id: 100,
                  id: 1002,
                  title: 'Duna',
                  isbn_13: '9788576573135',
                  cached_image: { url: 'https://assets.hardcover.app/duna-pt.jpg' },
                  language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                },
                {
                  book_id: 101,
                  id: 1012,
                  title: 'Messias de Duna',
                  isbn_13: '9788576573142',
                  cached_image: { url: 'https://assets.hardcover.app/messias-pt.jpg' },
                  language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                },
              ],
              editions: [
                {
                  book_id: 100,
                  id: 1001,
                  title: 'Dune (English)',
                  isbn_13: '9780441172719',
                  cached_image: { url: 'https://assets.hardcover.app/dune-en.jpg' },
                  language: { code2: 'en', code3: 'eng', language: 'English' },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response('{}', { status: 404 });
    });

    // 1. Sem token: lança missing_token sem chamar fetch
    const noTokenClient = createHttpBookMetadataClient({ fetchImpl: fakeFetch });
    await expect(
      noTokenClient.detectHardcoverSeries({
        title: 'Duna',
        authors: ['Frank Herbert'],
        language: 'Português',
      }),
    ).rejects.toMatchObject({
      name: 'HardcoverUnavailableError',
      reason: 'missing_token',
    });
    expect(calls).toHaveLength(0);

    // 2. Com token: extrai book_series, prioriza edição PT para idioma Português e mantém Média externa da obra
    const client = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-series-token',
      fetchImpl: fakeFetch,
    });

    const detected = await client.detectHardcoverSeries({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'Português',
    });

    expect(calls[0]?.headers.get('authorization')).toBe('Bearer hc-series-token');
    expect(detected).toEqual({
      seriesName: 'Dune',
      volumeNumber: 1,
      knownVolumes: [
        {
          title: 'Prelude to Dune',
          authors: ['Brian Herbert'],
          volumeNumber: 0.5,
          isbn: null,
          coverUrl: 'https://assets.hardcover.app/prelude.jpg',
          externalRating: null,
          externalRatingsCount: null,
          externalProvider: 'hardcover',
          externalWorkId: '99',
        },
        {
          title: 'Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 1,
          isbn: '9788576573135',
          coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
          externalRating: 4.55,
          externalRatingsCount: 18420,
          externalProvider: 'hardcover',
          externalWorkId: '100',
        },
        {
          title: 'Messias de Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 2,
          isbn: '9788576573142',
          coverUrl: 'https://assets.hardcover.app/messias-pt.jpg',
          externalRating: 4.21,
          externalRatingsCount: 9120,
          externalProvider: 'hardcover',
          externalWorkId: '101',
        },
      ],
    });

    // 3. Obra sem book_series retorna null limpo
    const standalone = await client.detectHardcoverSeries({
      title: 'Livro Sem Série',
      authors: ['Autora Única'],
      language: 'Português',
    });
    expect(standalone).toBeNull();

    // 4. 429 e erro GraphQL propagam HardcoverUnavailableError com motivo correto
    await expect(
      client.detectHardcoverSeries({
        title: 'rate-limit',
        authors: ['Frank Herbert'],
        language: null,
      }),
    ).rejects.toMatchObject({
      name: 'HardcoverUnavailableError',
      reason: 'rate_limited',
    });

    await expect(
      client.detectHardcoverSeries({
        title: 'graphql-error',
        authors: ['Frank Herbert'],
        language: null,
      }),
    ).rejects.toMatchObject({
      name: 'HardcoverUnavailableError',
      reason: 'request_failed',
    });
  });

  it('resultados normalizados da Hardcover (busca por texto e lookup por ISBN) carregam metadados de Série com volumes conhecidos e preservam Série no merge de ISBN', async () => {
    const dunaSeries = {
      seriesName: 'Crônicas de Duna',
      volumeNumber: 1,
      knownVolumes: [
        {
          title: 'Messias de Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 2,
          isbn: '978-85-7657-314-2',
          coverUrl: 'http://assets.hardcover.app/messias-pt.jpg',
          externalRating: 4.216,
          externalRatingsCount: 9120,
        },
        {
          title: 'Duna',
          authors: [],
          volumeNumber: 1,
          isbn: '9788576573135',
          coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
          externalRating: 4.55,
          externalRatingsCount: 18420,
        },
        {
          title: 'Prelúdio de Arrakis',
          authors: ['Brian Herbert'],
          volumeNumber: 0.5,
          isbn: null,
          coverUrl: null,
          externalRating: null,
          externalRatingsCount: 40, // invariante: sem nota -> contagem null e fonte null
        },
      ],
    };

    const hcDuna: RawExternalBook = {
      provider: 'hardcover',
      externalId: '100',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: null,
      publishedYear: 2017,
      totalPages: null,
      synopsis: null,
      rawCategories: ['Science Fiction'],
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
      series: dunaSeries,
    };

    const hcStandalone: RawExternalBook = {
      provider: 'hardcover',
      externalId: '200',
      title: 'Livro Único',
      authors: ['Autora Única'],
      isbn: '9788500000001',
      language: 'pt',
      publisher: 'Editora X',
      publishedYear: 2022,
      totalPages: 300,
      synopsis: 'História independente.',
      rawCategories: ['Fiction'],
      coverUrl: 'https://assets.hardcover.app/unico.jpg',
      externalRating: 4.2,
      externalRatingsCount: 300,
    };

    const brasilApiComplement: RawExternalBook = {
      provider: 'brasilapi',
      externalId: 'cbl-9788576573135',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'Português',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: 'Sinopse em português vinda da BrasilAPI.',
      rawCategories: ['Ficção científica'],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    };

    const client = createFakeClient({
      searchHardcover: vi.fn(async () => [hcDuna, hcStandalone]),
      lookupHardcoverByIsbn: vi.fn(async (isbn) => (isbn === '9788576573135' ? hcDuna : null)),
      lookupBrasilApiByIsbn: vi.fn(async (isbn) =>
        isbn === '9788576573135' ? brasilApiComplement : null,
      ),
    });

    const { app, cookie } = await setupAuthenticated(client);

    // 1. Busca textual é enxuta (sem árvore de Séries); Série é resolvida via lookup por ISBN ou detecção sob demanda
    const searchRes = await app.request('/api/books/search?q=Duna&lang=pt', {
      headers: { cookie },
    });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as BookSearchResponse;
    expect(searchBody.results).toHaveLength(2);
    expect(searchBody.results[0]?.work.title).toBe('Duna');

    // 2. Lookup por ISBN retorna contrato ExternalWork + ExternalEdition diretamente da Hardcover (sem merge com BrasilAPI; Série sob demanda)
    const isbnRes = await app.request('/api/books/isbn/9788576573135', {
      headers: { cookie },
    });
    expect(isbnRes.status).toBe(200);
    const isbnBody = (await isbnRes.json()) as BookIsbnResponse;
    expect(isbnBody.providersUsed).toEqual(['hardcover']);
    expect(isbnBody.work?.title).toBe('Duna');
    expect(isbnBody.editions[0]?.matchesIsbn).toBe(true);
  });

  it('adaptador HTTP Hardcover extrai book_series diretamente em searchHardcover e lookupHardcoverByIsbn', async () => {
    const queries: string[] = [];

    const bookSeriesPayload = [
      {
        position: 1,
        series: {
          id: 50,
          name: 'Dune',
          book_series: [
            {
              position: 1,
              book: {
                id: 100,
                title: 'Dune',
                rating: 4.55,
                ratings_count: 18420,
                cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                default_physical_edition_id: 1001,
                editions: [
                  {
                    id: 1001,
                    title: 'Dune (English)',
                    isbn_13: '9780441172719',
                    cached_image: { url: 'https://assets.hardcover.app/dune-en.jpg' },
                    language: { code2: 'en', code3: 'eng', language: 'English' },
                  },
                  {
                    id: 1002,
                    title: 'Duna',
                    isbn_13: '9788576573135',
                    cached_image: { url: 'https://assets.hardcover.app/duna-pt.jpg' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  },
                ],
              },
            },
            {
              position: 2,
              book: {
                id: 101,
                title: 'Dune Messiah',
                rating: 4.21,
                ratings_count: 9120,
                cached_image: { url: 'https://assets.hardcover.app/messiah-work.jpg' },
                cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                editions: [
                  {
                    id: 1012,
                    title: 'Messias de Duna',
                    isbn_13: '9788576573142',
                    cached_image: { url: 'https://assets.hardcover.app/messias-pt.jpg' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  },
                ],
              },
            },
          ],
        },
      },
    ];

    const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      if (parsed.query) {
        queries.push(parsed.query);
      }

      if (parsed.query?.includes('search(')) {
        return new Response(JSON.stringify({ data: { search: { ids: [100, 200] } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (parsed.query?.includes('books(')) {
        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 100,
                  title: 'Dune',
                  description: 'Arrakis epic.',
                  release_date: '1965-08-01',
                  pages: 412,
                  rating: 4.55,
                  ratings_count: 18420,
                  cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  cached_tags: { Genre: [{ tag: 'Science Fiction' }] },
                  default_physical_edition_id: 1001,
                  editions: [
                    {
                      id: 1001,
                      title: 'Dune (English)',
                      isbn_13: '9780441172719',
                      pages: 896,
                      release_date: '1990-09-01',
                      cached_image: { url: 'https://assets.hardcover.app/dune-en.jpg' },
                      publisher: { name: 'Ace' },
                      language: { code2: 'en', code3: 'eng', language: 'English' },
                    },
                    {
                      id: 1002,
                      title: 'Duna',
                      isbn_13: '9788576573135',
                      pages: 680,
                      release_date: '2017-03-10',
                      cached_image: { url: 'https://assets.hardcover.app/duna-pt.jpg' },
                      publisher: { name: 'Aleph' },
                      language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    },
                  ],
                  book_series: bookSeriesPayload,
                },
                {
                  id: 200,
                  title: 'Project Hail Mary',
                  rating: 4.72,
                  ratings_count: 25100,
                  cached_image: { url: 'https://assets.hardcover.app/phm.jpg' },
                  cached_contributors: [{ author: { name: 'Andy Weir' } }],
                  cached_tags: { Genre: [{ tag: 'Science Fiction' }] },
                  editions: [
                    {
                      id: 2001,
                      title: 'Devoradores de Estrelas',
                      isbn_13: '9788551007655',
                      language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    },
                  ],
                  book_series: [],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (parsed.query?.includes('editions(')) {
        return new Response(
          JSON.stringify({
            data: {
              editions: [
                {
                  id: 1002,
                  title: 'Duna',
                  isbn_13: '9788576573135',
                  pages: 680,
                  release_date: '2017-03-10',
                  cached_image: { url: 'https://assets.hardcover.app/duna-pt.jpg' },
                  publisher: { name: 'Aleph' },
                  language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  book: {
                    id: 100,
                    title: 'Dune',
                    description: null,
                    release_date: '1965-08-01',
                    pages: 412,
                    rating: 4.55,
                    ratings_count: 18420,
                    cached_image: { url: 'https://assets.hardcover.app/dune-work.jpg' },
                    cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                    cached_tags: { Genre: [{ tag: 'Science Fiction' }] },
                    book_series: bookSeriesPayload,
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-test-token',
      fetchImpl: fakeFetch,
    });

    const ptResults = await client.searchHardcover('Duna', 'pt');
    expect(queries.some((q) => q.includes('books(') && q.includes('book_series'))).toBe(false);
    expect(ptResults[0]?.title).toBe('Duna');
    expect(ptResults[0]?.series).toBeUndefined();

    const isbnResult = await client.lookupHardcoverByIsbn('9788576573135');
    expect(queries.some((q) => q.includes('editions(') && q.includes('book_series'))).toBe(true);
    expect(isbnResult?.series).toEqual({
      seriesName: 'Dune',
      volumeNumber: 1,
      knownVolumes: [
        {
          title: 'Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 1,
          isbn: '9788576573135',
          coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
          externalRating: 4.55,
          externalRatingsCount: 18420,
        },
        {
          title: 'Messias de Duna',
          authors: ['Frank Herbert'],
          volumeNumber: 2,
          isbn: '9788576573142',
          coverUrl: 'https://assets.hardcover.app/messias-pt.jpg',
          externalRating: 4.21,
          externalRatingsCount: 9120,
        },
      ],
    });
  });

  it('complementa sinopse em inglês da Hardcover em ISBN brasileiro via BrasilAPI e Google Books preservando a Média externa da Hardcover', async () => {
    const hardcoverEnglishForBr: RawExternalBook = {
      provider: 'hardcover',
      externalId: 'hc-100',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis:
        'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides, heir to a noble family tasked with ruling an inhospitable world.',
      rawCategories: ['Science Fiction'],
      coverUrl: 'https://assets.hardcover.app/duna-pt.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
    };

    const brasilApiPtSynopsis: RawExternalBook = {
      provider: 'brasilapi',
      externalId: 'cbl-9788576573135',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'Português',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis:
        'Ambientado no planeta desértico Arrakis, Duna conta a história de Paul Atreides, herdeiro de uma família nobre encarregada de governar um mundo inóspito.',
      rawCategories: ['Ficção científica'],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    };

    const hardcoverEnglishForBr2: RawExternalBook = {
      ...hardcoverEnglishForBr,
      externalId: 'hc-200',
      isbn: '9788535914849',
      title: 'O Problema dos Três Corpos',
    };

    const googleBooksPtSynopsis: RawExternalBook = {
      provider: 'google_books',
      externalId: 'gb-200',
      title: 'O Problema dos Três Corpos',
      authors: ['Cixin Liu'],
      isbn: '9788535914849',
      language: 'pt',
      publisher: 'Suma',
      publishedYear: 2016,
      totalPages: 320,
      synopsis:
        'Em meio à Revolução Cultural chinesa, um projeto militar secreto envia sinais ao espaço para estabelecer contato com civilizações extraterrestres.',
      rawCategories: ['Ficção científica'],
      coverUrl: 'https://books.googleusercontent.com/tres-corpos.jpg',
      externalRating: 4.1,
      externalRatingsCount: 250,
    };

    const lookupBrasilApiByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9788576573135') return brasilApiPtSynopsis;
      return null;
    });
    const lookupGoogleBooksByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9788535914849') return googleBooksPtSynopsis;
      return null;
    });

    const client = createFakeClient({
      lookupHardcoverByIsbn: vi.fn(async (isbn: string) => {
        if (isbn === '9788576573135') return hardcoverEnglishForBr;
        if (isbn === '9788535914849') return hardcoverEnglishForBr2;
        return null;
      }),
      lookupBrasilApiByIsbn,
      lookupGoogleBooksByIsbn,
    });

    const { app, cookie } = await setupAuthenticated(client);

    // Caso 1: Hardcover retorna ISBN 97885* -> não chama BrasilAPI nem Google Books no lookup de ISBN (sinopse PT é resolvida sob demanda via /api/books/synopsis)
    const res1 = await app.request('/api/books/isbn/9788576573135', { headers: { cookie } });
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(lookupGoogleBooksByIsbn).not.toHaveBeenCalled();
    expect(body1.providersUsed).toEqual(['hardcover']);
    expect(body1.work).toMatchObject({
      externalRating: 4.55,
      externalRatingsCount: 18420,
      externalRatingSource: 'hardcover',
    });

    // Caso 2: idem para segundo ISBN encontrado na Hardcover
    const res2 = await app.request('/api/books/isbn/9788535914849', { headers: { cookie } });
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(lookupGoogleBooksByIsbn).not.toHaveBeenCalled();
    expect(body2.providersUsed).toEqual(['hardcover']);
    expect(body2.work).toMatchObject({
      externalRating: 4.55,
      externalRatingsCount: 18420,
      externalRatingSource: 'hardcover',
    });
  });

  it('reconhece idioma Portuguese (BR) (pb/pob) e prioriza edições brasileiras sobre Portugal na busca e capas da Hardcover', async () => {
    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (body.query?.includes('HardcoverSearchBooks')) {
        return new Response(JSON.stringify({ data: { search: { ids: ['328491', '999001'] } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 328491,
                title: "Harry Potter and the Philosopher's Stone",
                description: 'A young wizard discovers his magical heritage.',
                rating: 4.6,
                ratings_count: 50000,
                cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                cached_tags: ['Fantasy'],
                editions: [
                  {
                    id: 32736763,
                    title: 'Harry Potter e a Pedra Filosofal',
                    isbn_13: '9789722365543',
                    isbn_10: '9722365541',
                    pages: 256,
                    release_date: '2020-01-01',
                    cached_image: { url: 'https://assets.hardcover.app/hp-pt-presenca.jpg' },
                    publisher: { name: 'Editorial Presença' },
                    country: { code2: 'pt', code3: 'prt', name: 'Portugal' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  },
                  {
                    id: 33422936,
                    title: 'Harry Potter e a Pedra Filosofal',
                    isbn_13: '9786555325379',
                    isbn_10: '6555325372',
                    pages: 264,
                    release_date: '2020-04-01',
                    cached_image: { url: 'https://assets.hardcover.app/hp-br-rocco.jpg' },
                    publisher: { name: 'Rocco' },
                    country: null,
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  },
                ],
                book_series: [],
              },
              {
                id: 999001,
                title: 'Fourth Wing',
                description: 'Dragons and war college.',
                rating: 4.5,
                ratings_count: 30000,
                cached_contributors: [{ author: { name: 'Rebecca Yarros' } }],
                cached_tags: ['Fantasy'],
                editions: [
                  {
                    id: 888001,
                    title: 'Quarta Asa',
                    isbn_13: '9789897777777',
                    pages: 540,
                    release_date: '2023-10-01',
                    cached_image: { url: 'https://assets.hardcover.app/quarta-asa-pt.jpg' },
                    publisher: { name: 'Editorial Presença' },
                    country: { code2: 'pt', code3: 'prt', name: 'Portugal' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  },
                  {
                    id: 888002,
                    title: 'Quarta Asa',
                    isbn_13: '9786559813742',
                    pages: 544,
                    release_date: '2024-05-01',
                    cached_image: { url: 'https://assets.hardcover.app/quarta-asa-br.jpg' },
                    publisher: { name: 'Planeta Minotauro' },
                    country: { code2: 'br', code3: 'bra', name: 'Brazil' },
                    language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                  },
                ],
                book_series: [],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const httpClient = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-test-token',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const { app, cookie } = await setupAuthenticated(httpClient);

    // 1. Busca por texto com filtro Português mantém edição pb/pob e escolhe Brasil em ambos os livros
    const searchRes = await app.request('/api/books/search?q=Harry+Potter&lang=pt', {
      headers: { cookie },
    });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as BookSearchResponse;
    expect(searchBody.results).toHaveLength(2);
    expect(searchBody.results[0]?.recommendedEdition).toMatchObject({
      title: 'Harry Potter e a Pedra Filosofal',
      publisher: 'Rocco',
      isbn: '9786555325379',
      language: 'Português',
      languageVariant: 'pt-BR',
      coverUrl: 'https://assets.hardcover.app/hp-br-rocco.jpg',
    });
    expect(searchBody.results[1]?.recommendedEdition).toMatchObject({
      title: 'Quarta Asa',
      publisher: 'Planeta Minotauro',
      isbn: '9786559813742',
      language: 'Português',
      languageVariant: 'pt-BR',
      coverUrl: 'https://assets.hardcover.app/quarta-asa-br.jpg',
    });

    // 2. Capas da Hardcover ordenam edições brasileiras antes das de Portugal
    const covers = await httpClient.searchHardcoverCovers('Harry Potter');
    const hpCovers = covers.filter((item) => item.title === 'Harry Potter e a Pedra Filosofal');
    expect(hpCovers.map((item) => item.coverUrl)).toEqual([
      'https://assets.hardcover.app/hp-br-rocco.jpg',
      'https://assets.hardcover.app/hp-pt-presenca.jpg',
    ]);
  });

  it('filtra duplicados, compilações e entradas não destacadas em book_series da Hardcover preservando volumes principais e extras', async () => {
    const queries: string[] = [];
    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (body.query) queries.push(body.query);

      if (body.query?.includes('HardcoverSearchBooks')) {
        return new Response(JSON.stringify({ data: { search: { ids: ['328491'] } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (body.query?.includes('HardcoverBookSeriesLinksByIds')) {
        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 328491,
                  title: "Harry Potter and the Philosopher's Stone",
                  cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                  book_series: [
                    {
                      position: 1,
                      featured: false,
                      compilation: false,
                      series: { id: 999, name: 'Wizarding World' },
                    },
                    {
                      position: 1,
                      featured: true,
                      compilation: false,
                      series: { id: 1185, name: 'Harry Potter' },
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (body.query?.includes('HardcoverSeriesVolumesBySeriesId')) {
        return new Response(
          JSON.stringify({
            data: {
              book_series: [
                {
                  position: 1,
                  featured: true,
                  compilation: true,
                  book: {
                    id: 1653906,
                    title: 'Harry Potter Collection #1-6',
                    compilation: true,
                    canonical_id: null,
                    book_status_id: 1,
                    cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                  },
                },
                {
                  position: 1,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 328491,
                    title: 'Harry Potter e a Pedra Filosofal',
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                    cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                  },
                },
                {
                  position: 2,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 1977408,
                    title: 'Harry Potter et la chambre des secrets (Duplicate)',
                    compilation: false,
                    canonical_id: 429306,
                    state: 'duplicate',
                    book_status_id: 2,
                    cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                  },
                },
                {
                  position: 3,
                  featured: false,
                  compilation: false,
                  book: {
                    id: 2763902,
                    title: 'Edição não destacada',
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                    cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                  },
                },
                {
                  position: 0.5,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 454247,
                    title: 'Harry Potter: The Prequel',
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                    cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                  },
                },
                {
                  position: null,
                  featured: true,
                  compilation: false,
                  book: {
                    id: 279285,
                    title: 'Harry Potter and the Cursed Child',
                    compilation: false,
                    canonical_id: null,
                    book_status_id: 1,
                    cached_contributors: [{ author: { name: 'J. K. Rowling' } }],
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify({ data: { ptEditions: [], editions: [] } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const httpClient = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-test-token',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const detected = await httpClient.detectHardcoverSeries({
      title: 'Harry Potter e a Pedra Filosofal',
      authors: ['J. K. Rowling'],
      language: 'Português',
    });

    expect(queries.some((q) => q.includes('canonical_id: { _is_null: true }'))).toBe(true);
    expect(queries.some((q) => q.includes('book_status_id: { _eq: 1 }'))).toBe(true);
    expect(queries.some((q) => q.includes('compilation: { _eq: false }'))).toBe(true);
    expect(detected?.seriesName).toBe('Harry Potter');
    expect(detected?.knownVolumes.map((v) => ({ title: v.title, vol: v.volumeNumber }))).toEqual([
      { title: 'Harry Potter e a Pedra Filosofal', vol: 1 },
      { title: 'Harry Potter: The Prequel', vol: 0.5 },
      { title: 'Harry Potter and the Cursed Child', vol: null },
    ]);
  });

  it('prioriza ISBN brasileiro acima de country e language inconsistentes na Hardcover', async () => {
    const fetchMock = vi.fn(async (_input: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (body.query?.includes('HardcoverSearchBooks')) {
        return new Response(JSON.stringify({ data: { search: { ids: ['5001'] } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 5001,
                title: 'Dune',
                cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                editions: [
                  {
                    id: 1,
                    title: 'Duna (sem ISBN BR mas marcada pb + br)',
                    isbn_13: null,
                    isbn_10: null,
                    pages: 680,
                    release_date: '2017-01-01',
                    cached_image: { url: 'https://assets.hardcover.app/duna-pb-no-isbn.jpg' },
                    publisher: { name: 'Editora Genérica' },
                    country: { code2: 'br', code3: 'bra', name: 'Brazil' },
                    language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                  },
                  {
                    id: 2,
                    title: 'Duna (ISBN BR com country/language inconsistentes)',
                    isbn_13: '9788576573135',
                    isbn_10: null,
                    pages: 680,
                    release_date: '2017-01-01',
                    cached_image: { url: 'https://assets.hardcover.app/duna-aleph.jpg' },
                    publisher: { name: 'Aleph' },
                    country: { code2: 'pt', code3: 'prt', name: 'Portugal' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  },
                ],
                book_series: [],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const httpClient = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-test-token',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const results = await httpClient.searchHardcover('Duna', 'pt');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: 'Duna (ISBN BR com country/language inconsistentes)',
      isbn: '9788576573135',
      publisher: 'Aleph',
      coverUrl: 'https://assets.hardcover.app/duna-aleph.jpg',
    });

    const covers = await httpClient.searchHardcoverCovers('Duna');
    expect(covers.map((c) => c.coverUrl)).toEqual([
      'https://assets.hardcover.app/duna-aleph.jpg',
      'https://assets.hardcover.app/duna-pb-no-isbn.jpg',
    ]);
  });

  it('POST /api/books/synopsis exige autenticação e resolve sinopse em português via BrasilAPI quando recebe ISBN brasileiro', async () => {
    const lookupBrasilApiByIsbn = vi.fn(async () => ({
      provider: 'brasilapi' as const,
      externalId: '9788576573135',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: 'Em um futuro distante, Paul Atreides lidera uma rebelião no planeta deserto Arrakis.',
      rawCategories: [],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    }));

    const client = createFakeClient({ lookupBrasilApiByIsbn });
    const { app, cookie } = await setupAuthenticated(client);

    const unauthRes = await app.request('/api/books/synopsis', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        isbn: '9788576573135',
        synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      }),
    });
    expect(unauthRes.status).toBe(401);

    const res = await app.request('/api/books/synopsis', {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        isbn: '9788576573135',
        synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { synopsis: string | null; provider: string | null };
    expect(body).toEqual({
      synopsis: 'Em um futuro distante, Paul Atreides lidera uma rebelião no planeta deserto Arrakis.',
      provider: 'brasilapi',
    });
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9788576573135');
  });

  it('POST /api/books/synopsis faz fallback para Google Books por ISBN quando BrasilAPI não retorna sinopse', async () => {
    const lookupBrasilApiByIsbn = vi.fn(async () => null);
    const lookupGoogleBooksByIsbn = vi.fn(async () => ({
      provider: 'google_books' as const,
      externalId: 'gb-duna',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'pt',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: '<p>Uma história sobre poder, política e sobrevivência no deserto de Arrakis.</p>',
      rawCategories: [],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    }));

    const client = createFakeClient({ lookupBrasilApiByIsbn, lookupGoogleBooksByIsbn });
    const { app, cookie } = await setupAuthenticated(client);

    const res = await app.request('/api/books/synopsis', {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        isbn: '9788576573135',
        synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { synopsis: string | null; provider: string | null };
    expect(body).toEqual({
      synopsis: 'Uma história sobre poder, política e sobrevivência no deserto de Arrakis.',
      provider: 'google_books',
    });
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9788576573135');
    expect(lookupGoogleBooksByIsbn).toHaveBeenCalledWith('9788576573135');
  });

  it('POST /api/books/synopsis busca no Google Books por título e autor em pt quando ISBN não traz sinopse em português e ignora livros divergentes', async () => {
    const lookupBrasilApiByIsbn = vi.fn(async () => null);
    const lookupGoogleBooksByIsbn = vi.fn(async () => ({
      provider: 'google_books' as const,
      externalId: 'gb-en',
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9780441172719',
      language: 'en',
      publisher: 'Ace',
      publishedYear: 1990,
      totalPages: 896,
      synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      rawCategories: [],
      coverUrl: null,
      externalRating: null,
      externalRatingsCount: null,
    }));
    const searchGoogleBooks = vi.fn(async () => [
      {
        provider: 'google_books' as const,
        externalId: 'gb-wrong-book',
        title: 'O Messias de Duna',
        authors: ['Frank Herbert'],
        isbn: '9788576573142',
        language: 'pt',
        publisher: 'Aleph',
        publishedYear: 2017,
        totalPages: 272,
        synopsis: 'Sinopse do segundo volume que não deve ser confundida com o primeiro livro.',
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
      {
        provider: 'google_books' as const,
        externalId: 'gb-wrong-sequel',
        title: 'Duna: Livro 2',
        authors: ['Frank Herbert'],
        isbn: null,
        language: 'pt',
        publisher: 'Aleph',
        publishedYear: 2018,
        totalPages: 300,
        synopsis: 'Sinopse de uma continuação numerada que não deve ser aceita para o primeiro livro.',
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
      {
        provider: 'google_books' as const,
        externalId: 'gb-wrong-author',
        title: 'Duna',
        authors: ['Outro Autor'],
        isbn: null,
        language: 'pt',
        publisher: null,
        publishedYear: null,
        totalPages: null,
        synopsis: 'Sinopse de outro autor que também não deve ser aceita.',
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
      {
        provider: 'google_books' as const,
        externalId: 'gb-match',
        title: 'Duna: Edição Especial',
        authors: ['Frank Herbert'],
        isbn: '9788576573135',
        language: 'pt',
        publisher: 'Aleph',
        publishedYear: 2017,
        totalPages: 680,
        synopsis: 'No planeta deserto de Arrakis, Paul Atreides enfrenta intrigas políticas e profecias.',
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
    ]);

    const client = createFakeClient({
      lookupBrasilApiByIsbn,
      lookupGoogleBooksByIsbn,
      searchGoogleBooks,
    });
    const { app, cookie } = await setupAuthenticated(client);

    const res = await app.request('/api/books/synopsis', {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        isbn: '9780441172719',
        synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { synopsis: string | null; provider: string | null };
    expect(body).toEqual({
      synopsis: 'No planeta deserto de Arrakis, Paul Atreides enfrenta intrigas políticas e profecias.',
      provider: 'google_books',
    });
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(lookupGoogleBooksByIsbn).toHaveBeenCalledWith('9780441172719');
    expect(searchGoogleBooks).toHaveBeenCalledWith('Duna Frank Herbert', 'pt');

    // Títulos hifenizados diferentes não devem casar por prefixo antes do hífen
    searchGoogleBooks.mockResolvedValueOnce([
      {
        provider: 'google_books' as const,
        externalId: 'gb-spider-woman',
        title: 'Spider-Woman',
        authors: ['Stan Lee'],
        isbn: null,
        language: 'pt',
        publisher: null,
        publishedYear: null,
        totalPages: null,
        synopsis: 'Sinopse de outro personagem hifenizado que não deve substituir o original.',
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
    ]);

    const hyphenRes = await app.request('/api/books/synopsis', {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Spider-Man',
        authors: ['Stan Lee'],
        isbn: null,
        synopsis: 'With great power comes great responsibility in New York.',
      }),
    });

    expect(hyphenRes.status).toBe(200);
    expect(await hyphenRes.json()).toEqual({
      synopsis: 'With great power comes great responsibility in New York.',
      provider: null,
    });
  });

  it('POST /api/books/synopsis faz curto-circuito quando a sinopse já está em português e mantém fallback original em falhas dos provedores', async () => {
    const lookupBrasilApiByIsbn = vi.fn(async () => {
      throw new Error('BrasilAPI indisponível');
    });
    const lookupGoogleBooksByIsbn = vi.fn(async () => {
      throw new Error('Google Books timeout');
    });
    const searchGoogleBooks = vi.fn(async () => {
      throw new Error('Google Books indisponível');
    });

    const client = createFakeClient({
      lookupBrasilApiByIsbn,
      lookupGoogleBooksByIsbn,
      searchGoogleBooks,
    });
    const { app, cookie } = await setupAuthenticated(client);

    const alreadyPtRes = await app.request('/api/books/synopsis', {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Duna',
        authors: ['Frank Herbert'],
        isbn: '9788576573135',
        synopsis: 'Uma história épica sobre política e sobrevivência no planeta deserto de Arrakis.',
      }),
    });

    expect(alreadyPtRes.status).toBe(200);
    expect(await alreadyPtRes.json()).toEqual({
      synopsis: 'Uma história épica sobre política e sobrevivência no planeta deserto de Arrakis.',
      provider: null,
    });
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(lookupGoogleBooksByIsbn).not.toHaveBeenCalled();
    expect(searchGoogleBooks).not.toHaveBeenCalled();

    const fallbackRes = await app.request('/api/books/synopsis', {
      method: 'POST',
      headers: {
        cookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Dune',
        authors: ['Frank Herbert'],
        isbn: '9788576573135',
        synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      }),
    });

    expect(fallbackRes.status).toBe(200);
    expect(await fallbackRes.json()).toEqual({
      synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      provider: null,
    });
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledTimes(1);
    expect(lookupGoogleBooksByIsbn).toHaveBeenCalledTimes(1);
    expect(searchGoogleBooks).toHaveBeenCalledTimes(1);
  });

  it('GET /api/books/isbn/:isbn busca sinopse em português no Google Books por título e autor mesmo para ISBN estrangeiro', async () => {
    const lookupHardcoverByIsbn = vi.fn(async () => ({
      provider: 'hardcover' as const,
      externalId: 'hc-dune-en',
      title: 'Dune',
      authors: ['Frank Herbert'],
      isbn: '9780441172719',
      language: 'en',
      publisher: 'Ace',
      publishedYear: 1990,
      totalPages: 896,
      synopsis: 'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides.',
      rawCategories: ['Science Fiction'],
      coverUrl: 'https://assets.hardcover.app/dune-en.jpg',
      externalRating: 4.45,
      externalRatingsCount: 15000,
    }));
    const lookupBrasilApiByIsbn = vi.fn(async () => null);
    const lookupGoogleBooksByIsbn = vi.fn(async () => null);
    const searchGoogleBooks = vi.fn(async () => [
      {
        provider: 'google_books' as const,
        externalId: 'gb-dune-pt',
        title: 'Dune',
        authors: ['Frank Herbert'],
        isbn: '9788576573135',
        language: 'pt',
        publisher: 'Aleph',
        publishedYear: 2017,
        totalPages: 680,
        synopsis: 'Em um futuro distante, Paul Atreides enfrenta intrigas no planeta deserto Arrakis.',
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
    ]);

    const client = createFakeClient({
      lookupHardcoverByIsbn,
      lookupBrasilApiByIsbn,
      lookupGoogleBooksByIsbn,
      searchGoogleBooks,
    });
    const { app, cookie } = await setupAuthenticated(client);

    const res = await app.request('/api/books/isbn/9780441172719', {
      headers: { cookie },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as BookIsbnResponse;
    expect(body.effectiveLang).toBe('all');
    expect(body.work).toMatchObject({
      title: 'Dune',
      externalRating: 4.45,
      externalRatingSource: 'hardcover',
    });
    expect(body.editions[0]).toMatchObject({
      language: 'Inglês',
      matchesIsbn: true,
    });
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(searchGoogleBooks).not.toHaveBeenCalled();
  });

  it('adaptador HTTP Hardcover carrega Edições sob demanda em 1 request GraphQL (ptEditions + topEditions, profundidade <= 2, deduplicado) e busca textual enxuta sem book_series', async () => {
    const queries: string[] = [];

    function maxGraphqlDepth(query: string): number {
      // Remove comentários e blocos de argumentos (...) para medir apenas profundidade de seleção
      const stripped = query.replace(/#.*$/gm, '');
      let parenDepth = 0;
      let depth = 0;
      let maxDepth = 0;
      for (const ch of stripped) {
        if (ch === '(') {
          parenDepth += 1;
        } else if (ch === ')') {
          parenDepth = Math.max(0, parenDepth - 1);
        } else if (parenDepth === 0) {
          if (ch === '{') {
            depth += 1;
            if (depth > maxDepth) maxDepth = depth;
          } else if (ch === '}') {
            depth = Math.max(0, depth - 1);
          }
        }
      }
      return Math.max(0, maxDepth - 1); // desconta wrapper operation { ... }
    }

    const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      if (parsed.query) queries.push(parsed.query);

      if (parsed.query?.includes('HardcoverWorkEditions')) {
        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 100,
                  title: 'Dune',
                  description: 'Arrakis epic.',
                  rating: 4.55,
                  ratings_count: 18420,
                  editions_count: 656,
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  cached_tags: { Genre: [{ tag: 'Science Fiction', count: 50 }] },
                  default_physical_edition_id: 1001,
                  default_cover_edition_id: 1001,
                },
              ],
              ptEditions: [
                {
                  id: 1002,
                  title: 'Duna',
                  subtitle: 'Edição Especial',
                  edition_format: 'Hardcover',
                  reading_format_id: 1,
                  isbn_13: '9788576573135',
                  pages: 680,
                  release_year: 2017,
                  users_count: 420,
                  cached_image: { url: 'https://assets.hardcover.app/duna-br.jpg' },
                  publisher: { name: 'Aleph' },
                  country: { code2: 'BR', name: 'Brazil' },
                  language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                },
                {
                  id: 1003,
                  title: 'Duna (Áudio)',
                  edition_format: 'Audible.com',
                  reading_format_id: 2,
                  isbn_13: '9786555550001',
                  pages: null,
                  audio_seconds: 30600,
                  release_year: 2021,
                  users_count: 95,
                  cached_image: { url: 'https://assets.hardcover.app/duna-audio.jpg' },
                  publisher: { name: 'Tocalivros' },
                  country: { code2: 'BR', name: 'Brazil' },
                  language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                },
              ],
              topEditions: [
                // Duplicata de 1002 deve ser deduplicada
                {
                  id: 1002,
                  title: 'Duna',
                  edition_format: 'Hardcover',
                  reading_format_id: 1,
                  isbn_13: '9788576573135',
                  pages: 680,
                  release_year: 2017,
                  users_count: 420,
                  cached_image: { url: 'https://assets.hardcover.app/duna-br.jpg' },
                  publisher: { name: 'Aleph' },
                  country: { code2: 'BR', name: 'Brazil' },
                  language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                },
                {
                  id: 1001,
                  title: 'Dune',
                  edition_format: 'Paperback',
                  reading_format_id: 1,
                  isbn_13: '9780441172719',
                  pages: 658,
                  release_year: 1990,
                  users_count: 15000,
                  cached_image: { url: 'https://assets.hardcover.app/dune-en.jpg' },
                  publisher: { name: 'Ace Books' },
                  country: { code2: 'US', name: 'United States' },
                  language: { code2: 'en', code3: 'eng', language: 'English' },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (parsed.query?.includes('search(')) {
        return new Response(JSON.stringify({ data: { search: { ids: [100] } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 100,
                title: 'Dune',
                editions_count: 656,
                cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                editions: [],
                ptEditions: [
                  {
                    id: 1002,
                    title: 'Duna',
                    edition_format: 'Hardcover',
                    reading_format_id: 1,
                    isbn_13: '9788576573135',
                    pages: 680,
                    release_year: 2017,
                    users_count: 420,
                    cached_image: { url: 'https://assets.hardcover.app/duna-br.jpg' },
                    publisher: { name: 'Aleph' },
                    country: { code2: 'BR', name: 'Brazil' },
                    language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                  },
                ],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const httpClient = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-token',
      fetchImpl: fakeFetch,
    });

    const works = await httpClient.searchHardcoverWorks!('Duna', 'pt');
    expect(works).toHaveLength(1);
    expect(works[0]?.editionsCount).toBe(656);
    expect(queries.some((q) => q.includes('book_series'))).toBe(false);

    queries.length = 0;
    const editionsResult = await httpClient.getHardcoverWorkEditions!('100', 'pt');
    expect(queries).toHaveLength(1);
    const workQuery = queries[0]!;
    expect(workQuery).toContain('ptEditions:');
    expect(workQuery).toContain('topEditions:');
    expect(maxGraphqlDepth(workQuery)).toBeLessThanOrEqual(2);
    expect(editionsResult?.editions.map((e) => e.editionId)).toEqual(['1002', '1003', '1001']);
    expect(editionsResult?.editions[0]).toMatchObject({
      editionFormat: 'Capa dura',
      readingFormat: 'fisico',
      languageVariant: 'pt-BR',
      subtitle: 'Edição Especial',
      usersCount: 420,
    });
    expect(editionsResult?.editions[1]).toMatchObject({
      editionFormat: 'Audiobook',
      readingFormat: 'audiobook',
      audioSeconds: 30600,
    });
  });

  it('GET /api/books/works/:provider/:workId/editions retorna Cache-Control, fallback PT->all, síntese para 0 edições, 429, 404 e 400', async () => {
    const getHardcoverWorkEditions = vi.fn(async (workId: string) => {
      if (workId === '404') return null;
      if (workId === '429') {
        throw new HardcoverUnavailableError('rate_limited', 'HTTP 429');
      }
      if (workId === 'empty') {
        return {
          provider: 'hardcover' as const,
          workId: 'empty',
          title: 'Obra Sem Edições',
          authors: ['Autora Exemplo'],
          synopsis: 'Sinopse geral.',
          rawCategories: ['Romance'],
          coverUrl: 'https://assets.hardcover.app/work-cover.jpg',
          externalRating: 4.1,
          externalRatingsCount: 12,
          editionsCount: 0,
          editions: [],
        };
      }
      return {
        provider: 'hardcover' as const,
        workId: '100',
        title: 'Dune',
        authors: ['Frank Herbert'],
        synopsis: 'Épico.',
        rawCategories: ['Science Fiction'],
        coverUrl: null,
        externalRating: 4.5,
        externalRatingsCount: 1000,
        editionsCount: 1,
        editions: [
          {
            editionId: 'en-1',
            title: 'Dune (EN)',
            subtitle: null,
            isbn: '9780441172719',
            publisher: 'Ace',
            publishedYear: 1990,
            totalPages: 658,
            audioSeconds: null,
            language: 'en',
            languageVariant: null,
            coverUrl: 'https://assets.hardcover.app/dune-en.jpg',
            readingFormat: 'fisico' as const,
            editionFormat: 'Brochura',
            usersCount: 500,
          },
        ],
      };
    });

    const client = createFakeClient({ getHardcoverWorkEditions });
    const { app, cookie } = await setupAuthenticated(client);

    const badProvider = await app.request('/api/books/works/google_books/123/editions', {
      headers: { cookie },
    });
    expect(badProvider.status).toBe(400);

    const notFound = await app.request('/api/books/works/hardcover/404/editions', {
      headers: { cookie },
    });
    expect(notFound.status).toBe(404);

    const rateLimited = await app.request('/api/books/works/hardcover/429/editions', {
      headers: { cookie },
    });
    expect(rateLimited.status).toBe(429);

    const emptyRes = await app.request('/api/books/works/hardcover/empty/editions?lang=pt', {
      headers: { cookie },
    });
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.headers.get('cache-control')).toBe('private, max-age=300');
    const emptyBody = (await emptyRes.json()) as BookWorkEditionsResponse;
    expect(emptyBody.editions).toHaveLength(1);
    expect(emptyBody.editions[0]?.isRecommended).toBe(true);
    expect(emptyBody.warning).toBeTruthy();

    const fallbackRes = await app.request('/api/books/works/hardcover/100/editions?lang=pt', {
      headers: { cookie },
    });
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.headers.get('cache-control')).toBe('private, max-age=300');
    const fallbackBody = (await fallbackRes.json()) as BookWorkEditionsResponse;
    expect(fallbackBody.effectiveLang).toBe('all');
    expect(fallbackBody.editions).toHaveLength(1);
    expect(fallbackBody.editions[0]?.editionId).toBe('en-1');
  });

  it('adaptador HTTP Hardcover executa lookupHardcoverWorkByIsbn em até 2 passos com profundidade <= 2 e redireciona duplicata oficial (canonical_id) preservando a Edição do ISBN', async () => {
    const calls: Array<{ query: string; variables: Record<string, unknown> }> = [];

    function maxGraphqlDepth(query: string): number {
      const stripped = query.replace(/#.*$/gm, '');
      let parenDepth = 0;
      let depth = 0;
      let maxDepth = 0;
      for (const ch of stripped) {
        if (ch === '(') {
          parenDepth += 1;
        } else if (ch === ')') {
          parenDepth = Math.max(0, parenDepth - 1);
        } else if (parenDepth === 0) {
          if (ch === '{') {
            depth += 1;
            maxDepth = Math.max(maxDepth, depth);
          } else if (ch === '}') {
            depth = Math.max(0, depth - 1);
          }
        }
      }
      return Math.max(0, maxDepth - 1);
    }

    const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const payload = JSON.parse(String(init?.body ?? '{}')) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      calls.push({ query: payload.query ?? '', variables: payload.variables ?? {} });

      if (payload.query?.includes('HardcoverEditionByIsbn')) {
        const isbn = String(payload.variables?.isbn ?? '');
        if (isbn === '9788576573135') {
          return new Response(
            JSON.stringify({
              data: {
                editions: [
                  {
                    id: 901,
                    title: 'Duna (Edição duplicada)',
                    isbn_13: '9788576573135',
                    isbn_10: '857657313X',
                    pages: 680,
                    release_date: '2017-01-01',
                    release_year: 2017,
                    users_count: 120,
                    reading_format_id: 1,
                    edition_format: 'Paperback',
                    cached_image: { url: 'https://assets.hardcover.app/duna-901.jpg' },
                    publisher: { name: 'Aleph' },
                    country: { code2: 'BR', code3: 'BRA', name: 'Brazil' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                    book: {
                      id: 999,
                      canonical_id: 100,
                      book_status_id: 4,
                      title: 'Duna Duplicada',
                      description: null,
                      rating: null,
                      ratings_count: 0,
                      editions_count: 1,
                      cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                      cached_tags: [],
                    },
                  },
                ],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ data: { editions: [] } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (payload.query?.includes('HardcoverWorkEditions')) {
        expect(payload.variables?.bookId).toBe(100);
        return new Response(
          JSON.stringify({
            data: {
              books: [
                {
                  id: 100,
                  title: 'Dune',
                  description: 'Classic sci-fi epic.',
                  rating: 4.55,
                  ratings_count: 18420,
                  editions_count: 656,
                  default_physical_edition_id: 501,
                  cached_contributors: [{ author: { name: 'Frank Herbert' } }],
                  cached_tags: { Genre: [{ tag: 'Science Fiction', count: 500 }] },
                },
              ],
              ptEditions: [
                {
                  id: 501,
                  title: 'Duna',
                  isbn_13: '9786586064018',
                  pages: 680,
                  release_date: '2021-01-01',
                  release_year: 2021,
                  users_count: 2500,
                  reading_format_id: 1,
                  edition_format: 'Hardcover',
                  cached_image: { url: 'https://assets.hardcover.app/duna-501.jpg' },
                  publisher: { name: 'Aleph' },
                  country: { code2: 'BR', code3: 'BRA', name: 'Brazil' },
                  language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                },
              ],
              topEditions: [
                {
                  id: 700,
                  title: 'Dune (English)',
                  isbn_13: '9780441172719',
                  pages: 896,
                  release_date: '1990-01-01',
                  release_year: 1990,
                  users_count: 15000,
                  reading_format_id: 1,
                  edition_format: 'Paperback',
                  cached_image: { url: 'https://assets.hardcover.app/dune-700.jpg' },
                  publisher: { name: 'Ace Books' },
                  country: { code2: 'US', code3: 'USA', name: 'United States' },
                  language: { code2: 'en', code3: 'eng', language: 'English' },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response('Unexpected query', { status: 500 });
    });

    const client = createHttpBookMetadataClient({
      hardcoverApiToken: 'token-isbn-test',
      fetchImpl: fakeFetch,
    });

    expect(typeof client.lookupHardcoverWorkByIsbn).toBe('function');
    const result = await client.lookupHardcoverWorkByIsbn!('9788576573135', 'pt');

    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(maxGraphqlDepth(call.query)).toBeLessThanOrEqual(2);
      expect(call.query).not.toContain('book_series');
    }

    expect(result).not.toBeNull();
    expect(result?.workId).toBe('100');
    expect(result?.title).toBe('Dune');
    expect(result?.externalRating).toBe(4.55);
    expect(result?.externalRatingsCount).toBe(18420);
    expect(result?.editionsCount).toBe(656);
    expect(result?.editions.map((ed) => ed.editionId)).toEqual(['901', '501', '700']);

    calls.length = 0;
    const miss = await client.lookupHardcoverWorkByIsbn!('9780000000000', 'pt');
    expect(miss).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('GET /api/books/isbn/:isbn retorna contrato ExternalWork + ExternalEdition com Cache-Control, matchedEditionId, alternância de idioma e cascata sequencial sem merge', async () => {
    const hcWork: RawExternalWorkWithEditions = {
      provider: 'hardcover',
      workId: 'hc-100',
      title: 'Dune',
      authors: ['Frank Herbert'],
      synopsis: 'Classic sci-fi epic.',
      rawCategories: ['Science Fiction'],
      coverUrl: 'https://assets.hardcover.app/dune-work.jpg',
      externalRating: 4.55,
      externalRatingsCount: 18420,
      editionsCount: 656,
      defaultPhysicalEditionId: 'ed-br-rec',
      editions: [
        {
          editionId: 'ed-br-isbn',
          title: 'Duna (Bolso)',
          subtitle: null,
          isbn: '9788576573135',
          publisher: 'Aleph',
          publishedYear: 2017,
          totalPages: 680,
          audioSeconds: null,
          language: 'pt',
          languageVariant: 'pt-BR',
          coverUrl: null,
          readingFormat: 'fisico',
          editionFormat: 'Brochura',
          usersCount: 50,
        },
        {
          editionId: 'ed-br-rec',
          title: 'Duna (Capa dura)',
          subtitle: null,
          isbn: '9786586064018',
          publisher: 'Aleph',
          publishedYear: 2021,
          totalPages: 680,
          audioSeconds: null,
          language: 'pb',
          languageVariant: 'pt-BR',
          coverUrl: 'https://assets.hardcover.app/duna-capa-dura.jpg',
          readingFormat: 'fisico',
          editionFormat: 'Capa dura',
          usersCount: 2500,
        },
        {
          editionId: 'ed-en-orig',
          title: 'Dune (English)',
          subtitle: null,
          isbn: '9780441172719',
          publisher: 'Ace Books',
          publishedYear: 1990,
          totalPages: 896,
          audioSeconds: null,
          language: 'en',
          languageVariant: null,
          coverUrl: 'https://assets.hardcover.app/dune-en.jpg',
          readingFormat: 'fisico',
          editionFormat: 'Brochura',
          usersCount: 15000,
        },
      ],
    };

    const lookupHardcoverWorkByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9788576573135' || isbn === '9780441172719' || isbn === '9788599999998') {
        return hcWork;
      }
      if (isbn === '9786555321456') {
        throw new HardcoverUnavailableError('rate_limited', 'HTTP 429');
      }
      return null;
    });
    const lookupBrasilApiByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9788535914849') {
        return {
          provider: 'brasilapi' as const,
          externalId: 'cbl-9788535914849',
          title: 'Vidas Secas',
          authors: ['Graciliano Ramos'],
          isbn: '9788535914849',
          language: 'pt',
          publisher: 'Record',
          publishedYear: 2019,
          totalPages: 176,
          synopsis: 'Sinopse CBL.',
          rawCategories: ['Ficção'],
          coverUrl: null,
          externalRating: null,
          externalRatingsCount: null,
        };
      }
      return null;
    });
    const lookupGoogleBooksByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9786555321456') {
        return {
          provider: 'google_books' as const,
          externalId: 'gb-ceruleo',
          title: 'A Casa no Mar Cerúleo',
          authors: ['TJ Klune'],
          isbn: '9786555321456',
          language: 'pt',
          publisher: 'Morro Branco',
          publishedYear: 2021,
          totalPages: 396,
          synopsis: 'Sinopse PT.',
          rawCategories: ['Fantasy'],
          coverUrl: null,
          externalRating: 4.7,
          externalRatingsCount: 50,
        };
      }
      if (isbn === '9788535914849') {
        return {
          provider: 'google_books' as const,
          externalId: 'gb-vidas',
          title: 'Vidas Secas GB',
          authors: ['Graciliano Ramos'],
          isbn: '9788535914849',
          language: 'pt',
          publisher: 'Record',
          publishedYear: 2019,
          totalPages: 176,
          synopsis: null,
          rawCategories: [],
          coverUrl: 'https://books.googleusercontent.com/vidas.jpg',
          externalRating: 4.9,
          externalRatingsCount: 100,
        };
      }
      return null;
    });
    const lookupOpenLibraryByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9781455563920') {
        return {
          provider: 'open_library' as const,
          externalId: 'ol-pachinko',
          title: 'Pachinko',
          authors: ['Min Jin Lee'],
          isbn: '9781455563920',
          language: 'en',
          publisher: 'Grand Central',
          publishedYear: 2017,
          totalPages: 490,
          synopsis: null,
          rawCategories: ['Historical Fiction'],
          coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg',
          externalRating: 4.3,
          externalRatingsCount: 4100,
        };
      }
      return null;
    });
    const searchGoogleBooks = vi.fn(async () => []);

    const client = createFakeClient({
      lookupHardcoverWorkByIsbn,
      lookupBrasilApiByIsbn,
      lookupGoogleBooksByIsbn,
      lookupOpenLibraryByIsbn,
      searchGoogleBooks,
    });
    const { app, cookie } = await setupAuthenticated(client);

    // 1. Validações de entrada
    const badIsbn = await app.request('/api/books/isbn/123', { headers: { cookie } });
    expect(badIsbn.status).toBe(400);
    const badLang = await app.request('/api/books/isbn/9788576573135?lang=es', {
      headers: { cookie },
    });
    expect(badLang.status).toBe(400);

    // 2. Hardcover hit (BR ISBN): não chama fallback nem sinopse; matchedEdition pinned 1º, Recomendada 2º
    const hcRes = await app.request('/api/books/isbn/9788576573135?lang=pt', {
      headers: { cookie },
    });
    expect(hcRes.status).toBe(200);
    expect(hcRes.headers.get('cache-control')).toBe('private, max-age=300');
    const hcBody = (await hcRes.json()) as BookIsbnResponse;
    expect(hcBody.isbn).toBe('9788576573135');
    expect(hcBody.effectiveLang).toBe('pt');
    expect(hcBody.matchedEditionId).toBe('ed-br-isbn');
    expect(hcBody.providersUsed).toEqual(['hardcover']);
    expect(hcBody.warning).toBeUndefined();
    expect(hcBody.work?.workId).toBe('hc-100');
    expect(hcBody.editions[0]?.editionId).toBe('ed-br-isbn');
    expect(hcBody.editions[0]?.matchesIsbn).toBe(true);
    expect(hcBody.editions[1]?.editionId).toBe('ed-br-rec');
    expect(hcBody.editions[1]?.isRecommended).toBe(true);
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(lookupGoogleBooksByIsbn).not.toHaveBeenCalled();
    expect(lookupOpenLibraryByIsbn).not.toHaveBeenCalled();
    expect(searchGoogleBooks).not.toHaveBeenCalled();

    // 3. Hardcover hit (ISBN estrangeiro com lang=pt): alterna automaticamente effectiveLang para 'all'
    const foreignHcRes = await app.request('/api/books/isbn/9780441172719?lang=pt', {
      headers: { cookie },
    });
    expect(foreignHcRes.status).toBe(200);
    const foreignHcBody = (await foreignHcRes.json()) as BookIsbnResponse;
    expect(foreignHcBody.effectiveLang).toBe('all');
    expect(foreignHcBody.matchedEditionId).toBe('ed-en-orig');
    expect(foreignHcBody.editions[0]?.editionId).toBe('ed-en-orig');
    expect(foreignHcBody.editions[0]?.matchesIsbn).toBe(true);

    // 3b. Hardcover hit sem nenhuma edição com matchesIsbn === true -> matchedEditionId é null
    const unmatchedHcRes = await app.request('/api/books/isbn/9788599999998?lang=pt', {
      headers: { cookie },
    });
    expect(unmatchedHcRes.status).toBe(200);
    const unmatchedHcBody = (await unmatchedHcRes.json()) as BookIsbnResponse;
    expect(unmatchedHcBody.work?.workId).toBe('hc-100');
    expect(unmatchedHcBody.editions.length).toBeGreaterThan(0);
    expect(unmatchedHcBody.editions.every((ed) => ed.matchesIsbn === false)).toBe(true);
    expect(unmatchedHcBody.matchedEditionId).toBeNull();

    // 4. Hardcover miss em ISBN BR -> BrasilAPI responde primeiro -> PARA (sem merge com Google/OL)
    const brFallbackRes = await app.request('/api/books/isbn/9788535914849?lang=pt', {
      headers: { cookie },
    });
    expect(brFallbackRes.status).toBe(200);
    expect(brFallbackRes.headers.get('cache-control')).toBe('private, max-age=300');
    const brFallbackBody = (await brFallbackRes.json()) as BookIsbnResponse;
    expect(brFallbackBody.providersUsed).toEqual(['brasilapi']);
    expect(brFallbackBody.warning).toBeUndefined();
    expect(brFallbackBody.work?.title).toBe('Vidas Secas');
    expect(brFallbackBody.editions).toHaveLength(1);
    expect(brFallbackBody.editions[0]?.coverUrl).toBeNull(); // NÃO mesclou com Google Books
    expect(brFallbackBody.editions[0]?.matchesIsbn).toBe(true);
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9788535914849');
    expect(lookupGoogleBooksByIsbn).not.toHaveBeenCalled();
    expect(lookupOpenLibraryByIsbn).not.toHaveBeenCalled();

    // 5. Hardcover 429 em ISBN BR -> BrasilAPI miss -> Google Books responde (com warning) -> PARA sem OL
    lookupBrasilApiByIsbn.mockClear();
    const rateLimitedRes = await app.request('/api/books/isbn/9786555321456?lang=pt', {
      headers: { cookie },
    });
    expect(rateLimitedRes.status).toBe(200);
    const rateLimitedBody = (await rateLimitedRes.json()) as BookIsbnResponse;
    expect(rateLimitedBody.providersUsed).toEqual(['google_books']);
    expect(rateLimitedBody.warning).toContain('Hardcover');
    expect(rateLimitedBody.work?.title).toBe('A Casa no Mar Cerúleo');
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9786555321456');
    expect(lookupGoogleBooksByIsbn).toHaveBeenCalledWith('9786555321456');
    expect(lookupOpenLibraryByIsbn).not.toHaveBeenCalled();

    // 6. ISBN estrangeiro miss -> pula BrasilAPI -> Google miss -> Open Library responde
    lookupBrasilApiByIsbn.mockClear();
    lookupGoogleBooksByIsbn.mockClear();
    const olRes = await app.request('/api/books/isbn/9781455563920?lang=pt', {
      headers: { cookie },
    });
    expect(olRes.status).toBe(200);
    const olBody = (await olRes.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).not.toHaveBeenCalled();
    expect(lookupGoogleBooksByIsbn).toHaveBeenCalledWith('9781455563920');
    expect(lookupOpenLibraryByIsbn).toHaveBeenCalledWith('9781455563920');
    expect(olBody.providersUsed).toEqual(['open_library']);
    expect(olBody.effectiveLang).toBe('all');
    expect(olBody.work?.title).toBe('Pachinko');
    expect(olBody.editions[0]?.matchesIsbn).toBe(true);

    // 7. Nenhum provedor encontra -> 200 com work: null, editions: [], matchedEditionId: null
    const missRes = await app.request('/api/books/isbn/9780000000000?lang=pt', {
      headers: { cookie },
    });
    expect(missRes.status).toBe(200);
    const missBody = (await missRes.json()) as BookIsbnResponse;
    expect(missBody).toMatchObject({
      isbn: '9780000000000',
      work: null,
      editions: [],
      matchedEditionId: null,
      effectiveLang: 'pt',
      providersUsed: [],
    });
  });

  it('cobre casos de borda do Ticket #48: 0 edições sem capa, todas as edições vazias, erro de rede (502) e fallback textual mínimo deduplicado', async () => {
    const getHardcoverWorkEditions = vi.fn(async (workId: string) => {
      if (workId === 'net-err') {
        throw new HardcoverUnavailableError('request_failed', 'ECONNRESET');
      }
      if (workId === 'zero-no-cover') {
        return {
          provider: 'hardcover' as const,
          workId: 'zero-no-cover',
          title: 'Obra Sem Edições Nem Capa',
          authors: [],
          synopsis: null,
          rawCategories: [],
          coverUrl: null,
          externalRating: null,
          externalRatingsCount: null,
          editionsCount: 0,
          editions: [],
        };
      }
      if (workId === 'all-empty') {
        return {
          provider: 'hardcover' as const,
          workId: 'all-empty',
          title: 'Obra Com Edições Vazias',
          authors: ['Autor Teste'],
          synopsis: null,
          rawCategories: [],
          coverUrl: null,
          externalRating: null,
          externalRatingsCount: null,
          editionsCount: 2,
          editions: [
            {
              editionId: 'e-1',
              title: 'Obra Com Edições Vazias (1)',
              subtitle: null,
              isbn: null,
              publisher: null,
              publishedYear: null,
              totalPages: null,
              audioSeconds: null,
              language: 'pt',
              languageVariant: null,
              coverUrl: null,
              readingFormat: null,
              editionFormat: null,
              usersCount: 0,
            },
            {
              editionId: 'e-2',
              title: 'Obra Com Edições Vazias (2)',
              subtitle: null,
              isbn: null,
              publisher: null,
              publishedYear: null,
              totalPages: null,
              audioSeconds: null,
              language: 'pt',
              languageVariant: null,
              coverUrl: null,
              readingFormat: null,
              editionFormat: null,
              usersCount: 0,
            },
          ],
        };
      }
      return null;
    });

    const searchOpenLibrary = vi.fn(async () => [
      {
        provider: 'open_library' as const,
        externalId: 'ol-1',
        title: 'Título Único',
        authors: [],
        isbn: null,
        language: null,
        publisher: null,
        publishedYear: null,
        totalPages: null,
        synopsis: null,
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
      // Duplicata por título + primeiro autor normalizados (sem ISBN)
      {
        provider: 'open_library' as const,
        externalId: 'ol-dup-title',
        title: 'titulo unico',
        authors: [],
        isbn: null,
        language: null,
        publisher: 'Ignorada',
        publishedYear: null,
        totalPages: null,
        synopsis: null,
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
      // Duplicata por ISBN
      {
        provider: 'open_library' as const,
        externalId: 'ol-isbn-1',
        title: 'Outro Livro',
        authors: ['Ana Silva'],
        isbn: '978-85-0000-001-1',
        language: 'en',
        publisher: 'Editora A',
        publishedYear: 2020,
        totalPages: null,
        synopsis: null,
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
      {
        provider: 'open_library' as const,
        externalId: 'ol-isbn-2',
        title: 'Outro Livro (Edição 2)',
        authors: ['Ana Silva'],
        isbn: '9788500000011',
        language: 'en',
        publisher: 'Editora B',
        publishedYear: 2021,
        totalPages: null,
        synopsis: null,
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
      // Sem título -> descartado
      {
        provider: 'open_library' as const,
        externalId: 'ol-blank',
        title: '   ',
        authors: ['Sem Título'],
        isbn: null,
        language: null,
        publisher: null,
        publishedYear: null,
        totalPages: null,
        synopsis: null,
        rawCategories: [],
        coverUrl: null,
        externalRating: null,
        externalRatingsCount: null,
      },
    ]);

    const client = createFakeClient({
      getHardcoverWorkEditions,
      searchOpenLibrary,
    });
    const { app, cookie } = await setupAuthenticated(client);

    // Erro de rede (request_failed) retorna 502 (distinto de 429 rate-limit)
    const netErrRes = await app.request('/api/books/works/hardcover/net-err/editions', {
      headers: { cookie },
    });
    expect(netErrRes.status).toBe(502);

    // 0 edições sem capa sintetiza 1 edição de contingência com aviso discreto
    const zeroRes = await app.request('/api/books/works/hardcover/zero-no-cover/editions?lang=pt', {
      headers: { cookie },
    });
    expect(zeroRes.status).toBe(200);
    const zeroBody = (await zeroRes.json()) as BookWorkEditionsResponse;
    expect(zeroBody.editions).toHaveLength(1);
    expect(zeroBody.editions[0]).toMatchObject({
      editionId: 'work-zero-no-cover',
      title: 'Obra Sem Edições Nem Capa',
      coverUrl: null,
      isRecommended: true,
    });
    expect(zeroBody.warning).toBeTruthy();

    // Todas as edições vazias permanecem visíveis
    const allEmptyRes = await app.request('/api/books/works/hardcover/all-empty/editions?lang=pt', {
      headers: { cookie },
    });
    expect(allEmptyRes.status).toBe(200);
    const allEmptyBody = (await allEmptyRes.json()) as BookWorkEditionsResponse;
    expect(allEmptyBody.editions).toHaveLength(2);
    expect(allEmptyBody.editions.every((e) => e.coverUrl === null && e.isbn === null && e.publisher === null)).toBe(true);

    // Fallback textual: aceita apenas title, deduplica por ISBN e título+primeiro autor, modela 1 Obra = 1 Edição
    const searchRes = await app.request('/api/books/search?q=fallback&lang=all', {
      headers: { cookie },
    });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as BookSearchResponse;
    expect(searchBody.providersUsed).toEqual(['open_library']);
    expect(searchBody.results).toHaveLength(2);
    expect(searchBody.results[0]?.work).toMatchObject({
      provider: 'open_library',
      title: 'Título Único',
      authors: [],
      externalRating: null,
      editionsCount: 1,
    });
    expect(searchBody.results[0]?.recommendedEdition).toMatchObject({
      title: 'Título Único',
      coverUrl: null,
      isbn: null,
      publisher: null,
      publishedYear: null,
      totalPages: null,
      editionFormat: null,
      usersCount: null,
    });
    expect(searchBody.results[1]?.recommendedEdition.isbn).toBe('9788500000011');
    expect(searchBody.results[1]?.work.title).toBe('Outro Livro');
  });

  it('busca textual na Hardcover solicita book_status_id/canonical_id, descarta duplicatas oficiais e deduplica por Work ID', async () => {
    const queries: string[] = [];

    const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query) queries.push(parsed.query);

      if (parsed.query?.includes('search(')) {
        return new Response(
          JSON.stringify({ data: { search: { ids: [201, 202, 203, 204, 201] } } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 201,
                title: 'The Little Prince',
                book_status_id: 1,
                canonical_id: null,
                state: 'normalized',
                rating: 4.23,
                ratings_count: 3836,
                users_count: 7164,
                editions_count: 656,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [],
                ptEditions: [],
              },
              {
                id: 202,
                title: 'The Little Prince (Deduped)',
                book_status_id: 4,
                canonical_id: null,
                state: 'normalized',
                rating: 4.0,
                ratings_count: 5,
                users_count: 10,
                editions_count: 1,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [],
                ptEditions: [],
              },
              {
                id: 203,
                title: 'The Little Prince (Canonical Alias)',
                book_status_id: 1,
                canonical_id: 201,
                state: 'normalized',
                rating: null,
                ratings_count: 0,
                users_count: 0,
                editions_count: 1,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [],
                ptEditions: [],
              },
              {
                id: 204,
                title: 'The Little Prince (State Duplicate)',
                book_status_id: 1,
                canonical_id: null,
                state: 'duplicate',
                rating: null,
                ratings_count: 0,
                users_count: 0,
                editions_count: 1,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [],
                ptEditions: [],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const httpClient = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-token',
      fetchImpl: fakeFetch,
    });

    const works = await httpClient.searchHardcoverWorks!('O Pequeno Príncipe', 'pt');
    const booksQuery = queries.find((q) => q.includes('HardcoverBooksByIds')) ?? '';

    expect(booksQuery).toContain('book_status_id');
    expect(booksQuery).toContain('canonical_id');
    expect(booksQuery).toContain('ratings_count');
    expect(booksQuery).toContain('editions_count');
    expect(booksQuery).toContain('users_count');
    expect(works.map((w) => w.workId)).toEqual(['201']);
  });

  it('promove Obra principal acima de duplicata BR não curada do mesmo Autor sem mesclar sinais', async () => {
    const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };

      if (parsed.query?.includes('search(')) {
        return new Response(
          JSON.stringify({ data: { search: { ids: [3196285, 115005] } } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 3196285,
                title: 'O Pequeno Príncipe',
                book_status_id: 1,
                canonical_id: null,
                state: 'normalized',
                rating: null,
                ratings_count: 0,
                users_count: 0,
                editions_count: 1,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [
                  {
                    id: 9001,
                    title: 'O Pequeno Príncipe',
                    isbn_13: '9786584956247',
                    publisher: { name: 'Dakasy' },
                    language: { code2: 'pt', code3: 'por', language: 'Portuguese' },
                  },
                ],
                ptEditions: [],
              },
              {
                id: 115005,
                title: 'The Little Prince',
                book_status_id: 1,
                canonical_id: null,
                state: 'normalized',
                rating: 4.23,
                ratings_count: 3836,
                users_count: 7164,
                editions_count: 656,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [
                  {
                    id: 1001,
                    title: 'The Little Prince',
                    isbn_13: '9780156012195',
                    publisher: { name: 'Harvest Books' },
                    language: { code2: 'en', code3: 'eng', language: 'English' },
                  },
                ],
                ptEditions: [
                  {
                    id: 1002,
                    title: 'O Pequeno Príncipe',
                    isbn_13: '9788595081512',
                    publisher: { name: 'HarperCollins' },
                    language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                  },
                ],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const httpClient = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-token',
      fetchImpl: fakeFetch,
    });

    const works = await httpClient.searchHardcoverWorks!('O Pequeno Príncipe', 'pt');
    expect(works.map((w) => w.workId)).toEqual(['115005', '3196285']);
    expect(works[0]).toMatchObject({
      workId: '115005',
      title: 'The Little Prince',
      externalRating: 4.23,
      externalRatingsCount: 3836,
      editionsCount: 656,
    });
    expect(works[1]).toMatchObject({
      workId: '3196285',
      title: 'O Pequeno Príncipe',
      externalRating: null,
      externalRatingsCount: 0,
      editionsCount: 1,
    });

    const legacyBooks = await httpClient.searchHardcover('O Pequeno Príncipe', 'pt');
    expect(legacyBooks.map((b) => b.externalId)).toEqual(['115005', '3196285']);
  });

  it('preserva ordem natural para livros distintos de autor prolífico, sequências, consulta parcial, sem autor e Obra BR de nicho', async () => {
    const scenarios: Array<{
      label: string;
      query: string;
      books: Array<Record<string, unknown>>;
      expectedIds: string[];
    }> = [
      {
        label: 'autor prolífico com livros distintos',
        query: 'O Enigma do Autor',
        books: [
          {
            id: 1,
            title: 'O Enigma do Autor',
            book_status_id: 1,
            canonical_id: null,
            ratings_count: 0,
            users_count: 1,
            editions_count: 1,
            cached_contributors: [{ author: { name: 'Autor Prolífico' } }],
            editions: [],
            ptEditions: [],
          },
          {
            id: 2,
            title: 'O Grande Clássico',
            book_status_id: 1,
            canonical_id: null,
            rating: 4.6,
            ratings_count: 15000,
            users_count: 25000,
            editions_count: 120,
            cached_contributors: [{ author: { name: 'Autor Prolífico' } }],
            editions: [],
            ptEditions: [],
          },
        ],
        expectedIds: ['1', '2'],
      },
      {
        label: 'consulta parcial ambígua do mesmo autor',
        query: 'O Homem',
        books: [
          {
            id: 10,
            title: 'O Homem Esquecido',
            book_status_id: 1,
            canonical_id: null,
            ratings_count: 0,
            users_count: 0,
            editions_count: 1,
            cached_contributors: [{ author: { name: 'Autor Prolífico' } }],
            editions: [],
            ptEditions: [],
          },
          {
            id: 11,
            title: 'O Homem Famoso',
            book_status_id: 1,
            canonical_id: null,
            rating: 4.4,
            ratings_count: 5000,
            users_count: 9000,
            editions_count: 80,
            cached_contributors: [{ author: { name: 'Autor Prolífico' } }],
            editions: [],
            ptEditions: [],
          },
        ],
        expectedIds: ['10', '11'],
      },
      {
        label: 'Obra BR legítima de nicho sem par compatível',
        query: 'Estreia Brasileira',
        books: [
          {
            id: 20,
            title: 'Estreia Brasileira',
            book_status_id: 1,
            canonical_id: null,
            ratings_count: 0,
            users_count: 0,
            editions_count: 1,
            cached_contributors: [{ author: { name: 'Autora Nacional' } }],
            editions: [],
            ptEditions: [],
          },
          {
            id: 21,
            title: 'Outro Livro Popular',
            book_status_id: 1,
            canonical_id: null,
            rating: 4.5,
            ratings_count: 4200,
            users_count: 8000,
            editions_count: 60,
            cached_contributors: [{ author: { name: 'Outra Autora' } }],
            editions: [],
            ptEditions: [],
          },
        ],
        expectedIds: ['20', '21'],
      },
      {
        label: 'sequência ou volume distinto do mesmo autor',
        query: 'Duna',
        books: [
          {
            id: 30,
            title: 'O Senhor dos Anéis: As Duas Torres',
            book_status_id: 1,
            canonical_id: null,
            ratings_count: 0,
            users_count: 0,
            editions_count: 1,
            cached_contributors: [{ author: { name: 'J.R.R. Tolkien' } }],
            editions: [],
            ptEditions: [],
          },
          {
            id: 31,
            title: 'O Senhor dos Anéis',
            book_status_id: 1,
            canonical_id: null,
            rating: 4.8,
            ratings_count: 10000,
            users_count: 20000,
            editions_count: 300,
            cached_contributors: [{ author: { name: 'J.R.R. Tolkien' } }],
            editions: [],
            ptEditions: [],
          },
        ],
        expectedIds: ['30', '31'],
      },
      {
        label: 'livros sem autor não são pareados',
        query: 'Sem Autor',
        books: [
          {
            id: 40,
            title: 'Sem Autor',
            book_status_id: 1,
            canonical_id: null,
            ratings_count: 0,
            users_count: 0,
            editions_count: 1,
            cached_contributors: [],
            editions: [],
            ptEditions: [],
          },
          {
            id: 41,
            title: 'Sem Autor',
            book_status_id: 1,
            canonical_id: null,
            rating: 4.3,
            ratings_count: 1200,
            users_count: 3000,
            editions_count: 25,
            cached_contributors: [],
            editions: [],
            ptEditions: [],
          },
        ],
        expectedIds: ['40', '41'],
      },
      {
        label: 'duplicata BR com sufixo de edição especial é promovida corretamente',
        query: 'O Pequeno Príncipe',
        books: [
          {
            id: 50,
            title: 'O Pequeno Príncipe - Edição Especial Brasileira',
            book_status_id: 1,
            canonical_id: null,
            ratings_count: 0,
            users_count: 0,
            editions_count: 1,
            cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
            editions: [],
            ptEditions: [],
          },
          {
            id: 51,
            title: 'The Little Prince',
            book_status_id: 1,
            canonical_id: null,
            rating: 4.23,
            ratings_count: 3836,
            users_count: 7164,
            editions_count: 656,
            cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
            editions: [],
            ptEditions: [
              {
                id: 510,
                title: 'O Pequeno Príncipe',
                language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
              },
            ],
          },
        ],
        expectedIds: ['51', '50'],
      },
    ];

    for (const scenario of scenarios) {
      const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
        if (parsed.query?.includes('search(')) {
          return new Response(
            JSON.stringify({
              data: { search: { ids: scenario.books.map((book) => book.id) } },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ data: { books: scenario.books } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      });

      const httpClient = createHttpBookMetadataClient({
        hardcoverApiToken: 'hc-token',
        fetchImpl: fakeFetch,
      });

      const works = await httpClient.searchHardcoverWorks!(scenario.query, 'pt');
      expect(works.map((w) => w.workId), scenario.label).toEqual(scenario.expectedIds);
    }
  });

  it('GET /api/books/search filtra duplicata oficial e reordena duplicata BR sem mesclar Média externa nem Edições', async () => {
    const fakeFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { query?: string };
      if (parsed.query?.includes('search(')) {
        return new Response(
          JSON.stringify({ data: { search: { ids: [999, 3196285, 115005] } } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          data: {
            books: [
              {
                id: 999,
                title: 'O Pequeno Príncipe (Duplicata Oficial)',
                book_status_id: 4,
                canonical_id: 115005,
                rating: 3.1,
                ratings_count: 2,
                users_count: 2,
                editions_count: 1,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [],
                ptEditions: [],
              },
              {
                id: 3196285,
                title: 'O Pequeno Príncipe',
                book_status_id: 1,
                canonical_id: null,
                rating: null,
                ratings_count: 0,
                users_count: 0,
                editions_count: 1,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [
                  {
                    id: 9001,
                    title: 'O Pequeno Príncipe',
                    isbn_13: '9786584956247',
                    publisher: { name: 'Dakasy' },
                    language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                  },
                ],
                ptEditions: [],
              },
              {
                id: 115005,
                title: 'The Little Prince',
                book_status_id: 1,
                canonical_id: null,
                rating: 4.23,
                ratings_count: 3836,
                users_count: 7164,
                editions_count: 656,
                cached_contributors: [{ author: { name: 'Antoine de Saint-Exupéry' } }],
                editions: [
                  {
                    id: 1001,
                    title: 'The Little Prince',
                    isbn_13: '9780156012195',
                    publisher: { name: 'Harvest Books' },
                    language: { code2: 'en', code3: 'eng', language: 'English' },
                  },
                ],
                ptEditions: [
                  {
                    id: 1002,
                    title: 'O Pequeno Príncipe',
                    isbn_13: '9788595081512',
                    publisher: { name: 'HarperCollins' },
                    language: { code2: 'pb', code3: 'pob', language: 'Portuguese (BR)' },
                  },
                ],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const httpClient = createHttpBookMetadataClient({
      hardcoverApiToken: 'hc-token',
      fetchImpl: fakeFetch,
    });
    const { app, cookie } = await setupAuthenticated(httpClient);

    const res = await app.request(
      `/api/books/search?q=${encodeURIComponent('O Pequeno Príncipe')}&lang=pt`,
      { headers: { cookie } },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as BookSearchResponse;
    expect(body.results.map((r) => r.work.workId)).toEqual(['115005', '3196285']);
    expect(body.results[0]?.work).toMatchObject({
      workId: '115005',
      title: 'The Little Prince',
      externalRating: 4.23,
      externalRatingsCount: 3836,
      editionsCount: 656,
    });
    expect(body.results[1]?.work).toMatchObject({
      workId: '3196285',
      title: 'O Pequeno Príncipe',
      externalRating: null,
      externalRatingsCount: null,
      editionsCount: 1,
    });
  });
});
