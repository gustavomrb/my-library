import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import { createHttpBookMetadataClient } from '@server/metadata/http-client.js';
import type { BookMetadataClient, RawExternalBook } from '@server/metadata/types.js';
import type { Book } from '@shared/books.js';
import {
  findExistingLibraryBook,
  type BookIsbnResponse,
  type BookSearchResponse,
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
    const ptBody = (await ptRes.json()) as BookSearchResponse;

    expect(client.searchGoogleBooks).toHaveBeenCalledWith('Duna', 'pt');
    expect(client.searchOpenLibrary).not.toHaveBeenCalled();
    expect(ptBody.lang).toBe('pt');
    expect(ptBody.providersUsed).toEqual(['google_books']);
    expect(ptBody.results).toHaveLength(1);
    expect(ptBody.results[0]).toMatchObject({
      provider: 'google_books',
      providersUsed: ['google_books'],
      title: 'Duna',
      authors: ['Frank Herbert'],
      isbn: '9788576573135',
      language: 'Português',
      publisher: 'Aleph',
      publishedYear: 2017,
      totalPages: 680,
      synopsis: 'Uma jornada épica no planeta Arrakis.',
      genres: ['Ficção científica', 'Clássico'],
      coverUrl: 'https://books.google.com/books/content?id=gb-duna-pt&printsec=frontcover',
      externalRating: 4.7,
      externalRatingsCount: 3420,
    });

    // Alternador lang=all
    const allRes = await app.request('/api/books/search?q=Duna&lang=all', { headers: { cookie } });
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as BookSearchResponse;
    expect(client.searchGoogleBooks).toHaveBeenCalledWith('Duna', 'all');
    expect(allBody.lang).toBe('all');
    expect(allBody.results).toHaveLength(2);
    expect(allBody.results[1]?.language).toBe('Inglês');
    expect(allBody.results[1]?.genres).toEqual(['Fantasia', 'Ficção científica']);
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
    expect(fallbackBody.results[0]).toMatchObject({
      provider: 'open_library',
      title: 'A Casa no Mar Cerúleo',
      language: 'Português',
      genres: ['Romance', 'Fantasia'],
      externalRating: 4.57,
      externalRatingsCount: 2810,
    });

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
    expect(mixedBody.results.every((book) => book.language === 'Português')).toBe(true);
    expect(mixedBody.results.map((book) => book.title).slice(0, 2)).toEqual([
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
    expect(fallbackBody.results[0]?.title).toBe('Hábitos Atômicos');
    expect(fallbackBody.results[0]?.language).toBe('Português');

    // 3. Com lang=all, resultados de outros idiomas continuam sendo retornados
    const allRes = await app.request('/api/books/search?q=Atomic%20Habits&lang=all', {
      headers: { cookie },
    });
    expect(allRes.status).toBe(200);
    const allBody = (await allRes.json()) as BookSearchResponse;
    expect(allBody.providersUsed).toEqual(['google_books']);
    expect(allBody.results.map((book) => book.title)).toEqual([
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
      lookupGoogleBooksByIsbn: vi.fn(async (isbn: string) => {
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

    // 1. ISBN brasileiro 97885: Google Books vazio -> BrasilAPI (CBL) + Open Library para capa e média externa
    const brRes = await app.request('/api/books/isbn/978-85-359-1484-9', {
      headers: { cookie },
    });
    expect(brRes.status).toBe(200);
    const brBody = (await brRes.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9788535914849');
    expect(brBody.isbn).toBe('9788535914849');
    expect(brBody.providersUsed).toEqual(['brasilapi', 'open_library']);
    expect(brBody.result).toMatchObject({
      title: 'Vidas Secas', // preserva título PT-BR da BrasilAPI
      authors: ['Graciliano Ramos'],
      publisher: 'Record',
      publishedYear: 2019,
      totalPages: 176,
      genres: ['Ficção literária', 'Clássico'],
      coverUrl: 'https://covers.openlibrary.org/b/id/777-L.jpg', // capa preenchida pela Open Library
      externalRating: 4.4,
      externalRatingsCount: 820,
      externalRatingSource: 'open_library',
    });

    // 2. ISBN brasileiro 97865: Google Books parcial -> BrasilAPI completa sinopse/páginas/editora/gênero
    const br65Res = await app.request('/api/books/isbn/9786580309313', {
      headers: { cookie },
    });
    expect(br65Res.status).toBe(200);
    const br65Body = (await br65Res.json()) as BookIsbnResponse;
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9786580309313');
    expect(br65Body.providersUsed).toEqual(['google_books', 'brasilapi']);
    expect(br65Body.result).toMatchObject({
      title: 'Torto Arado',
      publisher: 'Todavia',
      publishedYear: 2019,
      totalPages: 264,
      genres: ['Ficção literária'],
      coverUrl: 'https://books.googleusercontent.com/torto-arado.jpg',
      externalRating: 4.8,
      externalRatingsCount: 1950,
      externalRatingSource: 'google_books',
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
    expect(foreignBody.result).toMatchObject({
      title: 'Pachinko',
      language: 'Inglês',
      genres: ['Ficção literária'],
      externalRating: 4.3,
      externalRatingsCount: 4100,
    });

    // 4. Busca textual com ISBN brasileiro em /api/books/search delega para a cascata de ISBN
    const searchByIsbnRes = await app.request('/api/books/search?q=978-85-359-1484-9', {
      headers: { cookie },
    });
    expect(searchByIsbnRes.status).toBe(200);
    const searchByIsbnBody = (await searchByIsbnRes.json()) as BookSearchResponse;
    expect(searchByIsbnBody.results).toHaveLength(1);
    expect(searchByIsbnBody.results[0]?.title).toBe('Vidas Secas');
    expect(searchByIsbnBody.providersUsed).toEqual(['brasilapi', 'open_library']);

    // 5. Nenhum provedor encontra -> 200 com result: null
    const notFoundRes = await app.request('/api/books/isbn/9780000000000', {
      headers: { cookie },
    });
    expect(notFoundRes.status).toBe(200);
    const notFoundBody = (await notFoundRes.json()) as BookIsbnResponse;
    expect(notFoundBody.result).toBeNull();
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
});
