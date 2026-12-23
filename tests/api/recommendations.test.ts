import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import { recommendationsCache } from '@server/db/schema/index.js';
import {
  LlmProviderUnavailableError,
  type LlmProvider,
  type LlmRecommendationsResult,
  type RecommendationGenerationInput,
} from '@server/llm/types.js';
import type { BookMetadataClient, RawExternalBook } from '@server/metadata/types.js';
import type { BootstrapResponse, CreateBookInput } from '@shared/books.js';
import type {
  DismissRecommendationResponse,
  GenerateRecommendationsResponse,
  UpdateRecommendationItemResponse,
} from '@shared/recommendations.js';
import { normalizeSearchText } from '@shared/text.js';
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
    async detectHardcoverSeries() {
      return null;
    },
    async searchGoogleBooks(query) {
      const normalized = normalizeSearchText(query);
      for (const [needle, items] of Object.entries(resultsByQuery)) {
        if (normalized.includes(normalizeSearchText(needle))) {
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
  handler: (input: RecommendationGenerationInput) => Promise<LlmRecommendationsResult>,
) {
  const calls: RecommendationGenerationInput[] = [];
  const provider: LlmProvider = {
    async generateRecommendations(input) {
      calls.push(input);
      return handler(input);
    },
  };
  return { provider, calls };
}

describe('API do Motor de Recomendações com privacidade estrita e pós-validação', () => {
  const handles: TestDatabaseHandle[] = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        await handle.close();
      }
    }
  });

  async function setupAuthenticated(
    options: {
      llmProvider?: LlmProvider;
      metadataClient?: BookMetadataClient;
    } = {},
  ) {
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

    async function addBook(input: Omit<CreateBookInput, 'id'> & { id?: string }) {
      const res = await app.request('/api/books', {
        method: 'POST',
        headers: {
          cookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          id: input.id ?? crypto.randomUUID(),
          ...input,
        }),
      });
      expect(res.status).toBe(201);
      const data = (await res.json()) as { book: { id: string } };
      return data.book.id;
    }

    return { app, cookie, addBook, db: handle.db };
  }

  it('exige sessão e bloqueia geração em início a frio com menos de 3 Livros com sinal', async () => {
    const fakeLlm = createFakeLlmProvider(async () => ({
      forYou: [],
      becauseYouRead: [],
    }));
    const { app, cookie, addBook } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
    });

    // Sem sessão -> 401
    const unauthRes = await app.request('/api/recommendations/generate', {
      method: 'POST',
    });
    expect(unauthRes.status).toBe(401);

    // 2 Livros com sinal (Lido e Lendo) + 1 Livro Não iniciado (sem sinal) -> ainda < 3
    await addBook({
      title: 'Duna',
      authors: ['Frank Herbert'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'O Hobbit',
      authors: ['J.R.R. Tolkien'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
    });
    await addBook({
      title: 'Fundação',
      authors: ['Isaac Asimov'],
      ownershipStatus: 'lista_de_desejos',
      readingStatus: 'nao_iniciado',
    });

    const coldRes = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(coldRes.status).toBe(400);
    const coldBody = (await coldRes.json()) as {
      error: string;
      code?: string;
      currentSignalCount?: number;
      requiredSignalCount?: number;
    };
    expect(coldBody.code).toBe('INSUFFICIENT_SIGNAL');
    expect(coldBody.currentSignalCount).toBe(2);
    expect(coldBody.requiredSignalCount).toBe(3);
    expect(fakeLlm.calls).toHaveLength(0);

    const bootstrapRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    expect(bootstrapRes.status).toBe(200);
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.recommendationsCache).toBeNull();
    expect(bootstrap.dismissedRecommendations).toEqual([]);
  });

  it('envia apenas sinais estruturados nas 4 faixas, respeita prioridade de idioma e preserva privacidade estrita', async () => {
    const metadataByQuery: Record<string, RawExternalBook[]> = {
      'circe': [
        {
          provider: 'google_books',
          externalId: 'gb-circe',
          title: 'Circe',
          authors: ['Madeline Miller'],
          isbn: '9788542217001',
          language: 'pt',
          publisher: 'Planeta',
          publishedYear: 2019,
          totalPages: 368,
          synopsis: 'A história da feiticeira Circe sob uma nova perspectiva.',
          rawCategories: ['Fantasy', 'Fiction'],
          coverUrl: 'https://covers.example/circe.jpg',
          externalRating: 4.6,
          externalRatingsCount: 1520,
        },
      ],
    };

    const fakeLlm = createFakeLlmProvider(async () => ({
      forYou: [
        {
          title: 'Circe',
          authors: ['Madeline Miller'],
          reason: 'Combina mitologia envolvente com narrativa lírica.',
        },
      ],
      becauseYouRead: [],
    }));

    const { app, cookie, addBook } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
      metadataClient: createStubMetadataClient(metadataByQuery),
    });

    // Cria uma Prateleira com nome secreto para garantir que nunca vaze ao LLM
    const shelfRes = await app.request('/api/shelves', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        name: 'SEGREDO_PRATELEIRA_INTIMA',
      }),
    });
    expect(shelfRes.status).toBe(201);
    const shelfId = ((await shelfRes.json()) as { shelf: { id: string } }).shelf.id;

    // Faixa 1 — Positivo máximo (Favorito + 5,0★) com texto livre secreto e média externa
    const topBookId = await addBook({
      title: 'A Casa no Mar Cerúleo',
      authors: ['TJ Klune'],
      language: 'pt',
      genres: ['Fantasia'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      ratingHalfStars: 10,
      isFavorite: true,
      impressionText: 'SEGREDO_IMPRESSAO_AVALIACAO',
      externalRating: 4.91,
      externalRatingsCount: 98765,
      shelfIds: [shelfId],
    });

    // Adiciona Anotação secreta ao Livro
    const noteRes = await app.request(`/api/books/${topBookId}/notes`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        id: crypto.randomUUID(),
        type: 'pensamento',
        content: 'SEGREDO_ANOTACAO_PRIVADA',
      }),
    });
    expect(noteRes.status).toBe(201);

    // Faixa 2 — Positivo (Lido sem estrelas, em inglês -> habilita 'en')
    await addBook({
      title: 'Piranesi',
      authors: ['Susanna Clarke'],
      language: 'en',
      genres: ['Fantasia'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });

    // Livro Lendo em francês (NÃO Lido -> 'fr' NÃO deve entrar em preferredLanguages)
    await addBook({
      title: 'Le Petit Prince',
      authors: ['Antoine de Saint-Exupéry'],
      language: 'fr',
      genres: ['Clássico'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
    });

    // Faixa 3 — Neutro (2,5–3,0★ e Abandonado com momento_errado)
    await addBook({
      title: 'Livro Neutro Estrelas',
      authors: ['Autor Neutro'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      ratingHalfStars: 6,
    });
    await addBook({
      title: 'Livro Momento Errado',
      authors: ['Autor Momento'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'abandonado',
      abandonmentReason: 'momento_errado',
      abandonmentNote: 'SEGREDO_NOTA_ABANDONO',
    });

    // Faixa 4 — Negativo (0,5–2,0★ e Abandonado com nao_e_meu_estilo -> peso alto)
    await addBook({
      title: 'Livro Nota Baixa',
      authors: ['Autor Baixo'],
      language: 'pt',
      ownershipStatus: 'nao_possuo',
      readingStatus: 'lido',
      ratingHalfStars: 3,
    });
    await addBook({
      title: 'Livro Fora do Estilo',
      authors: ['Autor Rejeitado'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'abandonado',
      abandonmentReason: 'nao_e_meu_estilo',
      abandonmentNote: 'SEGREDO_OUTRA_NOTA_ABANDONO',
    });

    const genRes = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(genRes.status).toBe(200);
    expect(fakeLlm.calls).toHaveLength(1);

    const sentPayload = fakeLlm.calls[0]!;
    const serialized = JSON.stringify(sentPayload);

    // Garantia estrita de privacidade
    expect(serialized).not.toContain('SEGREDO_ANOTACAO_PRIVADA');
    expect(serialized).not.toContain('SEGREDO_IMPRESSAO_AVALIACAO');
    expect(serialized).not.toContain('SEGREDO_NOTA_ABANDONO');
    expect(serialized).not.toContain('SEGREDO_OUTRA_NOTA_ABANDONO');
    expect(serialized).not.toContain('SEGREDO_PRATELEIRA_INTIMA');
    expect(serialized).not.toContain('4.91');
    expect(serialized).not.toContain('98765');

    // Prioridade de idioma: português + inglês (Lido), mas NÃO francês (apenas Lendo)
    expect(sentPayload.preferredLanguages).toEqual(['pt', 'en']);

    // Classificação nas 4 faixas
    expect(sentPayload.profile.topPositive.map((b) => b.title)).toEqual([
      'A Casa no Mar Cerúleo',
    ]);
    expect(sentPayload.profile.positive.map((b) => b.title)).toEqual(
      expect.arrayContaining(['Piranesi', 'Le Petit Prince']),
    );
    expect(sentPayload.profile.neutral.map((b) => b.title)).toEqual(
      expect.arrayContaining(['Livro Neutro Estrelas', 'Livro Momento Errado']),
    );
    const negByTitle = new Map(sentPayload.profile.negative.map((b) => [b.title, b]));
    expect(negByTitle.get('Livro Nota Baixa')?.weight).toBe('normal');
    expect(negByTitle.get('Livro Fora do Estilo')?.weight).toBe('high');
    expect(negByTitle.get('Livro Fora do Estilo')?.abandonmentReason).toBe('nao_e_meu_estilo');
  });

  it('pós-valida via BookMetadataClient, descarta alucinações/Biblioteca/dispensados, varia âncoras e persiste ações e fallback', async () => {
    const metadataByQuery: Record<string, RawExternalBook[]> = {
      'circe': [
        {
          provider: 'google_books',
          externalId: 'gb-circe',
          title: 'Circe',
          authors: ['Madeline Miller'],
          isbn: '9788542217001',
          language: 'pt',
          publisher: 'Planeta',
          publishedYear: 2019,
          totalPages: 368,
          synopsis: 'A jornada da feiticeira Circe em sua ilha.',
          rawCategories: ['Fantasy'],
          coverUrl: 'https://covers.example/circe.jpg',
          externalRating: 4.6,
          externalRatingsCount: 1520,
        },
      ],
      'a cancao de aquiles': [
        {
          provider: 'google_books',
          externalId: 'gb-aquiles',
          title: 'A Canção de Aquiles',
          authors: ['Madeline Miller'],
          isbn: '9788542219128',
          language: 'pt',
          publisher: 'Planeta',
          publishedYear: 2020,
          totalPages: 392,
          synopsis: 'A amizade e o amor entre Pátroclo e Aquiles.',
          rawCategories: ['Fantasy', 'Romance'],
          coverUrl: 'https://covers.example/aquiles.jpg',
          externalRating: 4.8,
          externalRatingsCount: 4120,
        },
      ],
      'o mar sem estrelas': [
        {
          provider: 'google_books',
          externalId: 'gb-mar-sem-estrelas',
          title: 'O Mar Sem Estrelas',
          authors: ['Erin Morgenstern'],
          isbn: '9788551005927',
          language: 'pt',
          publisher: 'Intrínseca',
          publishedYear: 2020,
          totalPages: 512,
          synopsis: 'Um jovem descobre um livro misterioso na biblioteca da universidade.',
          rawCategories: ['Fantasy'],
          coverUrl: 'https://covers.example/mar-sem-estrelas.jpg',
          externalRating: 4.3,
          externalRatingsCount: 890,
        },
      ],
      'o nome do vento': [
        {
          provider: 'google_books',
          externalId: 'gb-nome-do-vento',
          title: 'O Nome do Vento',
          authors: ['Patrick Rothfuss'],
          isbn: '9788599296493',
          language: 'pt',
          publisher: 'Arqueiro',
          publishedYear: 2009,
          totalPages: 656,
          synopsis: 'A história de Kvothe contada por ele mesmo.',
          rawCategories: ['Fantasy'],
          coverUrl: 'https://covers.example/nome-do-vento.jpg',
          externalRating: 4.7,
          externalRatingsCount: 5300,
        },
      ],
    };

    let shouldFail = false;
    const fakeLlm = createFakeLlmProvider(async (input) => {
      if (shouldFail) {
        throw new LlmProviderUnavailableError(
          'O limite temporário do provedor de IA foi atingido. Tente novamente mais tarde.',
        );
      }
      return {
        forYou: [
          // Já está na Biblioteca -> deve ser filtrado
          {
            title: 'Duna',
            authors: ['Frank Herbert'],
            reason: 'Já está na Biblioteca.',
          },
          // Alucinação (não existe no BookMetadataClient) -> deve ser descartado
          {
            title: 'Livro Alucinado Inexistente',
            authors: ['Autor Fantasma'],
            reason: 'Alucinação.',
          },
          // Válido
          {
            title: 'Circe',
            authors: ['Madeline Miller'],
            reason: 'Fantasia lírica alinhada aos seus favoritos.',
          },
          // Válido (será dispensado depois)
          {
            title: 'O Nome do Vento',
            authors: ['Patrick Rothfuss'],
            reason: 'Narrativa épica e envolvente.',
          },
        ],
        becauseYouRead: input.anchors.map((anchor, index) => ({
          anchorBookId: anchor.bookId,
          items:
            index === 0
              ? [
                  {
                    title: 'A Canção de Aquiles',
                    authors: ['Madeline Miller'],
                    reason: `Porque você adorou ${anchor.title}.`,
                  },
                ]
              : [
                  {
                    title: 'O Mar Sem Estrelas',
                    authors: ['Erin Morgenstern'],
                    reason: `Atmosfera mágica parecida com ${anchor.title}.`,
                  },
                ],
        })),
      };
    });

    const { app, cookie, addBook } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
      metadataClient: createStubMetadataClient(metadataByQuery),
    });

    // 3 Livros Lidos com sinal positivo (permite variar âncoras entre gerações)
    await addBook({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      ratingHalfStars: 10,
      isFavorite: true,
    });
    await addBook({
      title: 'Piranesi',
      authors: ['Susanna Clarke'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      ratingHalfStars: 9,
    });
    await addBook({
      title: 'A Casa no Mar Cerúleo',
      authors: ['TJ Klune'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      ratingHalfStars: 8,
    });

    // 1ª geração
    const gen1Res = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(gen1Res.status).toBe(200);
    const gen1 = (await gen1Res.json()) as GenerateRecommendationsResponse;

    expect(gen1.cache.librarySnapshotCount).toBe(3);
    expect(gen1.cache.payload.forYou.map((c) => c.title)).toEqual([
      'Circe',
      'O Nome do Vento',
    ]);
    expect(gen1.cache.payload.forYou[0]).toMatchObject({
      title: 'Circe',
      coverUrl: 'https://covers.example/circe.jpg',
      synopsis: 'A jornada da feiticeira Circe em sua ilha.',
      externalRating: 4.6,
      externalRatingsCount: 1520,
      externalRatingSource: 'google_books',
      status: 'active',
    });
    expect(gen1.cache.payload.becauseYouRead).toHaveLength(2);
    const firstBatchAnchors = gen1.cache.payload.becauseYouRead.map((s) => s.anchorBookTitle);

    // Ação "Quero ler": atualiza cartão para saved_wishlist
    const circeCard = gen1.cache.payload.forYou[0]!;
    const savedBookId = crypto.randomUUID();
    const patchRes = await app.request(`/api/recommendations/items/${circeCard.id}`, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'saved_wishlist', savedBookId }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as UpdateRecommendationItemResponse;
    expect(patched.item.status).toBe('saved_wishlist');
    expect(patched.item.savedBookId).toBe(savedBookId);

    // Ação "Não tenho interesse": remove do cache e grava em dismissed_recommendations
    const nomeDoVentoCard = gen1.cache.payload.forYou[1]!;
    const dismissRes = await app.request('/api/recommendations/dismiss', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        itemId: nomeDoVentoCard.id,
        title: nomeDoVentoCard.title,
        authors: nomeDoVentoCard.authors,
        isbn: nomeDoVentoCard.isbn,
      }),
    });
    expect(dismissRes.status).toBe(200);
    const dismissed = (await dismissRes.json()) as DismissRecommendationResponse;
    expect(dismissed.dismissed.title).toBe('O Nome do Vento');
    expect(dismissed.cache?.payload.forYou.map((c) => c.title)).toEqual(['Circe']);

    // Falha / cota do provedor de IA preserva o cache anterior intacto
    shouldFail = true;
    const failRes = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(failRes.status).toBe(502);

    const bootstrapAfterFailRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    const bootstrapAfterFail = (await bootstrapAfterFailRes.json()) as BootstrapResponse;
    expect(bootstrapAfterFail.recommendationsCache?.id).toBe(gen1.cache.id);
    expect(bootstrapAfterFail.recommendationsCache?.payload.forYou[0]?.status).toBe(
      'saved_wishlist',
    );
    expect(bootstrapAfterFail.dismissedRecommendations).toHaveLength(1);

    // 2ª geração bem-sucedida: "O Nome do Vento" (dispensado) nunca retorna e âncoras variam
    shouldFail = false;
    const gen2Res = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(gen2Res.status).toBe(200);
    const gen2 = (await gen2Res.json()) as GenerateRecommendationsResponse;

    expect(gen2.cache.payload.forYou.map((c) => c.title)).toEqual(['Circe']);
    const secondBatchAnchors = gen2.cache.payload.becauseYouRead.map((s) => s.anchorBookTitle);
    // A 3ª obra elegível ("A Casa no Mar Cerúleo") que não foi usada na 1ª leva deve entrar agora
    expect(secondBatchAnchors).toContain('A Casa no Mar Cerúleo');
    expect(secondBatchAnchors).not.toEqual(firstBatchAnchors);
  });

  it('descarta candidatos em idioma não autorizado na pós-validação e preserva cache anterior quando nenhum candidato é validado', async () => {
    const metadataByQuery: Record<string, RawExternalBook[]> = {
      'circe': [
        {
          provider: 'google_books',
          externalId: 'gb-circe',
          title: 'Circe',
          authors: ['Madeline Miller'],
          isbn: '9788542217001',
          language: 'pt',
          publisher: 'Planeta',
          publishedYear: 2019,
          totalPages: 368,
          synopsis: 'A história de Circe.',
          rawCategories: ['Fantasy'],
          coverUrl: 'https://covers.example/circe.jpg',
          externalRating: 4.6,
          externalRatingsCount: 1520,
        },
      ],
      'le rouge et le noir': [
        {
          provider: 'google_books',
          externalId: 'gb-rouge',
          title: 'Le Rouge et le Noir',
          authors: ['Stendhal'],
          isbn: '9782070360000',
          language: 'fr',
          publisher: 'Gallimard',
          publishedYear: 1830,
          totalPages: 500,
          synopsis: 'Romance francês.',
          rawCategories: ['Classics'],
          coverUrl: 'https://covers.example/rouge.jpg',
          externalRating: 4.2,
          externalRatingsCount: 300,
        },
      ],
    };

    let returnOnlyHallucinations = false;
    const fakeLlm = createFakeLlmProvider(async () => {
      if (returnOnlyHallucinations) {
        return {
          forYou: [
            {
              title: 'Título Completamente Inventado',
              authors: ['Ninguém'],
              reason: 'Alucinação pura.',
            },
          ],
          becauseYouRead: [],
        };
      }
      return {
        forYou: [
          {
            title: 'Le Rouge et le Noir',
            authors: ['Stendhal'],
            reason: 'Em francês (idioma não autorizado).',
          },
          {
            title: 'Circe',
            authors: ['Madeline Miller'],
            reason: 'Em português (autorizado).',
          },
        ],
        becauseYouRead: [],
      };
    });

    const { app, cookie, addBook } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
      metadataClient: createStubMetadataClient(metadataByQuery),
    });

    await addBook({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'Piranesi',
      authors: ['Susanna Clarke'],
      language: 'en',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'O Hobbit',
      authors: ['J.R.R. Tolkien'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
    });

    const gen1Res = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(gen1Res.status).toBe(200);
    const gen1 = (await gen1Res.json()) as GenerateRecommendationsResponse;
    // Livro em 'fr' é descartado mesmo com preferredLanguages = ['pt', 'en']
    expect(gen1.cache.payload.forYou.map((c) => c.title)).toEqual(['Circe']);

    // Se a próxima tentativa só trouxer alucinações, retorna 502 e preserva o cache anterior
    returnOnlyHallucinations = true;
    const emptyRes = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(emptyRes.status).toBe(502);

    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.recommendationsCache?.id).toBe(gen1.cache.id);
    expect(bootstrap.recommendationsCache?.payload.forYou.map((c) => c.title)).toEqual(['Circe']);
  });

  it('enriquece Recomendações com Hardcover como provedor primário preservando externalRatingSource', async () => {
    const searchGoogleBooks = vi.fn(async () => []);
    const metadataClient: BookMetadataClient = {
      searchHardcover: vi.fn(async (query: string): Promise<RawExternalBook[]> => {
        if (normalizeSearchText(query).includes('circe')) {
          return [
            {
              provider: 'hardcover',
              externalId: 'hc-circe',
              title: 'Circe',
              authors: ['Madeline Miller'],
              isbn: '9788542217001',
              language: 'pt',
              publisher: 'Planeta',
              publishedYear: 2019,
              totalPages: 368,
              synopsis: 'Na casa de Hélio, nasce Circe.',
              rawCategories: ['Fantasy'],
              coverUrl: 'https://assets.hardcover.app/circe-pt.jpg',
              externalRating: 4.52,
              externalRatingsCount: 9400,
            },
          ];
        }
        return [];
      }),
      searchHardcoverCovers: vi.fn(async () => []),
      lookupHardcoverByIsbn: vi.fn(async () => null),
      detectHardcoverSeries: vi.fn(async () => null),
      searchGoogleBooks,
      lookupGoogleBooksByIsbn: vi.fn(async () => null),
      lookupBrasilApiByIsbn: vi.fn(async () => null),
      searchOpenLibrary: vi.fn(async () => []),
      lookupOpenLibraryByIsbn: vi.fn(async () => null),
    };

    const fakeLlm = createFakeLlmProvider(async () => ({
      forYou: [
        {
          title: 'Circe',
          authors: ['Madeline Miller'],
          reason: 'Fantasia mitológica envolvente.',
        },
      ],
      becauseYouRead: [],
    }));

    const { app, cookie, addBook } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
      metadataClient,
    });

    await addBook({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'O Hobbit',
      authors: ['J.R.R. Tolkien'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'Fundação',
      authors: ['Isaac Asimov'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
    });

    const res = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as GenerateRecommendationsResponse;

    expect(body.cache.payload.forYou).toHaveLength(1);
    expect(body.cache.payload.forYou[0]).toMatchObject({
      title: 'Circe',
      externalRating: 4.52,
      externalRatingsCount: 9400,
      externalRatingSource: 'hardcover',
      coverUrl: 'https://assets.hardcover.app/circe-pt.jpg',
    });
    expect(metadataClient.searchHardcover).toHaveBeenCalled();
    expect(searchGoogleBooks).not.toHaveBeenCalled();
  });

  it('resolve sinopse em português na pós-validação de Recomendações quando Hardcover retorna inglês e mantém fallback original quando não encontra PT-BR', async () => {
    const lookupBrasilApiByIsbn = vi.fn(async (isbn: string) => {
      if (isbn === '9788542217001') {
        return {
          provider: 'brasilapi' as const,
          externalId: isbn,
          title: 'Circe',
          authors: ['Madeline Miller'],
          isbn,
          language: 'pt',
          publisher: 'Planeta',
          publishedYear: 2019,
          totalPages: 368,
          synopsis: 'Na casa de Hélio, deus do sol, nasce Circe, uma filha que descobre o poder da feitiçaria.',
          rawCategories: [],
          coverUrl: null,
          externalRating: null,
          externalRatingsCount: null,
        };
      }
      return null;
    });

    const metadataClient: BookMetadataClient = {
      searchHardcover: vi.fn(async (query: string): Promise<RawExternalBook[]> => {
        const norm = normalizeSearchText(query);
        if (norm.includes('circe')) {
          return [
            {
              provider: 'hardcover',
              externalId: 'hc-circe',
              title: 'Circe',
              authors: ['Madeline Miller'],
              isbn: '9788542217001',
              language: 'pt',
              publisher: 'Planeta',
              publishedYear: 2019,
              totalPages: 368,
              synopsis: 'In the house of Helios, god of the sun, a daughter is born with the power of witchcraft.',
              rawCategories: ['Fantasy'],
              coverUrl: 'https://assets.hardcover.app/circe-pt.jpg',
              externalRating: 4.52,
              externalRatingsCount: 9400,
            },
          ];
        }
        if (norm.includes('piranesi')) {
          return [
            {
              provider: 'hardcover',
              externalId: 'hc-piranesi',
              title: 'Piranesi',
              authors: ['Susanna Clarke'],
              isbn: '9781635575637',
              language: 'pt',
              publisher: 'Morro Branco',
              publishedYear: 2021,
              totalPages: 256,
              synopsis: 'Piranesi lives in the House, exploring infinite halls and tides.',
              rawCategories: ['Fantasy'],
              coverUrl: 'https://assets.hardcover.app/piranesi.jpg',
              externalRating: 4.35,
              externalRatingsCount: 5100,
            },
          ];
        }
        return [];
      }),
      searchHardcoverCovers: vi.fn(async () => []),
      lookupHardcoverByIsbn: vi.fn(async () => null),
      detectHardcoverSeries: vi.fn(async () => null),
      searchGoogleBooks: vi.fn(async () => []),
      lookupGoogleBooksByIsbn: vi.fn(async () => null),
      lookupBrasilApiByIsbn,
      searchOpenLibrary: vi.fn(async () => []),
      lookupOpenLibraryByIsbn: vi.fn(async () => null),
    };

    const fakeLlm = createFakeLlmProvider(async () => ({
      forYou: [
        {
          title: 'Circe',
          authors: ['Madeline Miller'],
          reason: 'Fantasia mitológica envolvente.',
        },
        {
          title: 'Piranesi',
          authors: ['Susanna Clarke'],
          reason: 'Fantasia atmosférica e misteriosa.',
        },
      ],
      becauseYouRead: [],
    }));

    const { app, cookie, addBook } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
      metadataClient,
    });

    await addBook({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'O Hobbit',
      authors: ['J.R.R. Tolkien'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'Fundação',
      authors: ['Isaac Asimov'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
    });

    const res = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as GenerateRecommendationsResponse;

    expect(body.cache.payload.forYou).toHaveLength(2);
    expect(body.cache.payload.forYou[0]).toMatchObject({
      title: 'Circe',
      synopsis: 'Na casa de Hélio, deus do sol, nasce Circe, uma filha que descobre o poder da feitiçaria.',
    });
    expect(body.cache.payload.forYou[1]).toMatchObject({
      title: 'Piranesi',
      synopsis: 'Piranesi lives in the House, exploring infinite halls and tides.',
    });
    expect(lookupBrasilApiByIsbn).toHaveBeenCalledWith('9788542217001');
  });

  it('persiste externalProvider e externalWorkId em novos cards (Hardcover e fallback), preserva em PATCH e mantém retrocompatibilidade com cards legados', async () => {
    const metadataClient: BookMetadataClient = {
      searchHardcoverWorks: vi.fn(async (query: string) => {
        if (normalizeSearchText(query).includes('circe')) {
          return [
            {
              provider: 'hardcover' as const,
              workId: 'hc-work-circe-42',
              title: 'Circe',
              authors: ['Madeline Miller'],
              synopsis: 'Na casa de Hélio, nasce Circe.',
              rawCategories: ['Fantasy'],
              coverUrl: 'https://assets.hardcover.app/circe.jpg',
              externalRating: 4.6,
              externalRatingsCount: 9400,
              editionsCount: 12,
              editions: [
                {
                  editionId: 'hc-ed-circe-1',
                  title: 'Circe',
                  subtitle: null,
                  isbn: '9788542217001',
                  publisher: 'Planeta',
                  publishedYear: 2019,
                  totalPages: 368,
                  audioSeconds: null,
                  language: 'pt',
                  languageVariant: 'pt-BR' as const,
                  coverUrl: 'https://assets.hardcover.app/circe.jpg',
                  readingFormat: 'fisico' as const,
                  editionFormat: 'Brochura',
                  usersCount: 500,
                },
              ],
            },
          ];
        }
        return [];
      }),
      searchHardcover: vi.fn(async () => []),
      searchHardcoverCovers: vi.fn(async () => []),
      lookupHardcoverByIsbn: vi.fn(async () => null),
      detectHardcoverSeries: vi.fn(async () => null),
      searchGoogleBooks: vi.fn(async (query: string): Promise<RawExternalBook[]> => {
        if (normalizeSearchText(query).includes('nome do vento')) {
          return [
            {
              provider: 'google_books',
              externalId: 'gb-nome-do-vento',
              title: 'O Nome do Vento',
              authors: ['Patrick Rothfuss'],
              isbn: '9788599296493',
              language: 'pt',
              publisher: 'Arqueiro',
              publishedYear: 2009,
              totalPages: 656,
              synopsis: 'A jornada de Kvothe em primeira pessoa.',
              rawCategories: ['Fantasy'],
              coverUrl: 'https://covers.example/nome-do-vento.jpg',
              externalRating: 4.7,
              externalRatingsCount: 5300,
            },
          ];
        }
        return [];
      }),
      lookupGoogleBooksByIsbn: vi.fn(async () => null),
      lookupBrasilApiByIsbn: vi.fn(async () => null),
      searchOpenLibrary: vi.fn(async () => []),
      lookupOpenLibraryByIsbn: vi.fn(async () => null),
    };

    const fakeLlm = createFakeLlmProvider(async () => ({
      forYou: [
        {
          title: 'Circe',
          authors: ['Madeline Miller'],
          reason: 'Mitologia envolvente.',
        },
        {
          title: 'O Nome do Vento',
          authors: ['Patrick Rothfuss'],
          reason: 'Fantasia épica.',
        },
      ],
      becauseYouRead: [],
    }));

    const { app, cookie, addBook, db } = await setupAuthenticated({
      llmProvider: fakeLlm.provider,
      metadataClient,
    });

    await addBook({
      title: 'Duna',
      authors: ['Frank Herbert'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'O Hobbit',
      authors: ['J.R.R. Tolkien'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
    });
    await addBook({
      title: 'Fundação',
      authors: ['Isaac Asimov'],
      language: 'pt',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
    });

    // 1. Geração persiste externalProvider e externalWorkId no JSONB
    const genRes = await app.request('/api/recommendations/generate', {
      method: 'POST',
      headers: { cookie },
    });
    expect(genRes.status).toBe(200);
    const genBody = (await genRes.json()) as GenerateRecommendationsResponse;
    expect(genBody.cache.payload.forYou).toHaveLength(2);

    const circe = genBody.cache.payload.forYou.find((c) => c.title === 'Circe')!;
    const kvothe = genBody.cache.payload.forYou.find((c) => c.title === 'O Nome do Vento')!;

    expect(circe.externalProvider).toBe('hardcover');
    expect(circe.externalWorkId).toBe('hc-work-circe-42');
    expect(kvothe.externalProvider).toBe('google_books');
    expect(kvothe.externalWorkId).toBe('gb-nome-do-vento');

    // 2. PATCH preserva externalProvider e externalWorkId
    const savedBookId = await addBook({
      title: 'Circe',
      authors: ['Madeline Miller'],
      ownershipStatus: 'lista_de_desejos',
      readingStatus: 'nao_iniciado',
    });
    const patchRes = await app.request(`/api/recommendations/items/${circe.id}`, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'saved_wishlist', savedBookId }),
    });
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as UpdateRecommendationItemResponse;
    expect(patchBody.item.externalProvider).toBe('hardcover');
    expect(patchBody.item.externalWorkId).toBe('hc-work-circe-42');

    // 3. Retrocompatibilidade: payload legado sem externalProvider/externalWorkId é lido normalmente
    await db.delete(recommendationsCache);
    await db.insert(recommendationsCache).values({
      id: crypto.randomUUID(),
      generatedAt: new Date(),
      librarySnapshotCount: 3,
      payload: {
        forYou: [
          {
            id: crypto.randomUUID(),
            title: 'Recomendação Legada',
            authors: ['Autora Legada'],
            isbn: '9788535914849',
            language: 'Português',
            publisher: 'Record',
            publishedYear: 2019,
            totalPages: 176,
            synopsis: 'Card gravado antes da spec #46.',
            genres: ['Clássicos'],
            coverUrl: null,
            externalRating: null,
            externalRatingsCount: null,
            externalRatingSource: null,
            reason: 'Card legado sem campos externos.',
            status: 'active',
            savedBookId: null,
          },
        ],
        becauseYouRead: [],
      },
    });

    const bootstrapRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    expect(bootstrapRes.status).toBe(200);
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.recommendationsCache?.payload.forYou).toHaveLength(1);
    const legacy = bootstrap.recommendationsCache!.payload.forYou[0]!;
    expect(legacy.title).toBe('Recomendação Legada');
    expect(legacy.externalProvider).toBeUndefined();
    expect(legacy.externalWorkId).toBeUndefined();
  });
});
