import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import type { Book } from '@shared/books.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

describe('Ciclo de leitura: Progresso, Avaliação, Favorito, Motivo de abandono e transições', () => {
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

    async function createBook(body: Record<string, unknown>) {
      const res = await app.request('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      });
      return res;
    }

    async function patchBook(id: string, body: Record<string, unknown>) {
      return app.request(`/api/books/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      });
    }

    return { app, cookie, createBook, patchBook };
  }

  it('normaliza Progresso de leitura sincronizando página atual e percentual (0–100%) em ambas as direções e mantendo current_page = null sem total de páginas', async () => {
    const { createBook, patchBook } = await setupAuthenticated();

    // Livro COM total de páginas (250)
    const withPagesRes = await createBook({
      title: 'Duna',
      authors: ['Frank Herbert'],
      readingStatus: 'lendo',
      totalPages: 250,
    });
    expect(withPagesRes.status).toBe(201);
    const { book: bookWithPages } = (await withPagesRes.json()) as { book: Book };

    // Atualiza por página atual -> calcula percentual arredondado
    const p1 = await patchBook(bookWithPages.id, { currentPage: 125 });
    expect(p1.status).toBe(200);
    const b1 = ((await p1.json()) as { book: Book }).book;
    expect(b1.currentPage).toBe(125);
    expect(b1.progressPercent).toBe(50);

    // Arredondamento: 2 / 250 = 0.8% -> 1%
    const p2 = await patchBook(bookWithPages.id, { currentPage: 2 });
    expect(p2.status).toBe(200);
    const b2 = ((await p2.json()) as { book: Book }).book;
    expect(b2.currentPage).toBe(2);
    expect(b2.progressPercent).toBe(1);

    // Clamp acima do total de páginas -> 250 e 100%
    const p3 = await patchBook(bookWithPages.id, { currentPage: 300 });
    expect(p3.status).toBe(200);
    const b3 = ((await p3.json()) as { book: Book }).book;
    expect(b3.currentPage).toBe(250);
    expect(b3.progressPercent).toBe(100);

    // Atualiza por percentual direto -> recalcula página atual (round(0.75 * 250) = 188)
    const p4 = await patchBook(bookWithPages.id, { progressPercent: 75 });
    expect(p4.status).toBe(200);
    const b4 = ((await p4.json()) as { book: Book }).book;
    expect(b4.progressPercent).toBe(75);
    expect(b4.currentPage).toBe(188);

    // Remover total de páginas mantém percentual e define currentPage = null
    const p5 = await patchBook(bookWithPages.id, { totalPages: null });
    expect(p5.status).toBe(200);
    const b5 = ((await p5.json()) as { book: Book }).book;
    expect(b5.totalPages).toBeNull();
    expect(b5.progressPercent).toBe(75);
    expect(b5.currentPage).toBeNull();

    // Informar total de páginas novamente sincroniza currentPage a partir do percentual (round(0.75 * 200) = 150)
    const p6 = await patchBook(bookWithPages.id, { totalPages: 200 });
    expect(p6.status).toBe(200);
    const b6 = ((await p6.json()) as { book: Book }).book;
    expect(b6.totalPages).toBe(200);
    expect(b6.progressPercent).toBe(75);
    expect(b6.currentPage).toBe(150);

    // Livro SEM total de páginas
    const withoutPagesRes = await createBook({
      title: 'Livro em Audiobook',
      authors: ['Autor Exemplo'],
      readingStatus: 'lendo',
    });
    expect(withoutPagesRes.status).toBe(201);
    const { book: bookWithoutPages } = (await withoutPagesRes.json()) as { book: Book };

    // Percentual direto funciona com currentPage = null
    const p7 = await patchBook(bookWithoutPages.id, { progressPercent: 64 });
    expect(p7.status).toBe(200);
    const b7 = ((await p7.json()) as { book: Book }).book;
    expect(b7.progressPercent).toBe(64);
    expect(b7.currentPage).toBeNull();

    // Tentar enviar currentPage sem totalPages retorna 400
    const p8 = await patchBook(bookWithoutPages.id, { currentPage: 30 });
    expect(p8.status).toBe(400);

    // Percentual fora de 0..100 retorna 400
    const p9 = await patchBook(bookWithoutPages.id, { progressPercent: 101 });
    expect(p9.status).toBe(400);

    const p10 = await patchBook(bookWithoutPages.id, { progressPercent: -5 });
    expect(p10.status).toBe(400);
  });

  it('aplica restrições de Avaliação (0,5–5,0 e/ou impressão geral parcial/removível), Favorito independente e Motivo de abandono', async () => {
    const { createBook, patchBook } = await setupAuthenticated();

    // Não permite criar Livro em Não iniciado com Avaliação ou Favorito
    const badCreateRating = await createBook({
      title: 'Livro Bloqueado',
      authors: ['Autor'],
      readingStatus: 'nao_iniciado',
      ratingHalfStars: 8,
    });
    expect(badCreateRating.status).toBe(400);

    const badCreateFav = await createBook({
      title: 'Livro Bloqueado',
      authors: ['Autor'],
      readingStatus: 'nao_iniciado',
      isFavorite: true,
    });
    expect(badCreateFav.status).toBe(400);

    const createRes = await createBook({
      title: 'A Redoma de Vidro',
      authors: ['Sylvia Plath'],
      readingStatus: 'nao_iniciado',
    });
    expect(createRes.status).toBe(201);
    const { book } = (await createRes.json()) as { book: Book };

    // Em Não iniciado: rejeita Avaliação, Favorito e Motivo de abandono
    expect((await patchBook(book.id, { ratingHalfStars: 9 })).status).toBe(400);
    expect((await patchBook(book.id, { impressionText: 'Muito marcante' })).status).toBe(400);
    expect((await patchBook(book.id, { isFavorite: true })).status).toBe(400);
    expect((await patchBook(book.id, { abandonmentReason: 'nao_me_prendeu' })).status).toBe(400);

    // Move para Lendo -> permite Favorito sem estrelas e Avaliação parcial (só texto ou só estrelas)
    expect((await patchBook(book.id, { readingStatus: 'lendo' })).status).toBe(200);

    const favOnlyRes = await patchBook(book.id, { isFavorite: true });
    expect(favOnlyRes.status).toBe(200);
    const favOnly = ((await favOnlyRes.json()) as { book: Book }).book;
    expect(favOnly.isFavorite).toBe(true);
    expect(favOnly.ratingHalfStars).toBeNull();

    // Impressão geral sem estrelas
    const textOnlyRes = await patchBook(book.id, {
      impressionText: '  Escrita afiada e íntima.  ',
    });
    expect(textOnlyRes.status).toBe(200);
    const textOnly = ((await textOnlyRes.json()) as { book: Book }).book;
    expect(textOnly.impressionText).toBe('Escrita afiada e íntima.');
    expect(textOnly.ratingHalfStars).toBeNull();

    // Estrelas em passos de 0,5 (1..10): aceita 1 (0,5★) e 10 (5,0★), rejeita 0 e 11
    expect((await patchBook(book.id, { ratingHalfStars: 0 })).status).toBe(400);
    expect((await patchBook(book.id, { ratingHalfStars: 11 })).status).toBe(400);

    const halfStarRes = await patchBook(book.id, { ratingHalfStars: 1 });
    expect(halfStarRes.status).toBe(200);
    expect(((await halfStarRes.json()) as { book: Book }).book.ratingHalfStars).toBe(1);

    const fiveStarRes = await patchBook(book.id, { ratingHalfStars: 10 });
    expect(fiveStarRes.status).toBe(200);
    expect(((await fiveStarRes.json()) as { book: Book }).book.ratingHalfStars).toBe(10);

    // Remover estrelas e texto (removível) mantendo Favorito
    const clearEvalRes = await patchBook(book.id, {
      ratingHalfStars: null,
      impressionText: '   ',
    });
    expect(clearEvalRes.status).toBe(200);
    const clearedEval = ((await clearEvalRes.json()) as { book: Book }).book;
    expect(clearedEval.ratingHalfStars).toBeNull();
    expect(clearedEval.impressionText).toBeNull();
    expect(clearedEval.isFavorite).toBe(true);

    // Motivo de abandono não permitido em Lendo ou Pausado
    expect((await patchBook(book.id, { abandonmentReason: 'momento_errado' })).status).toBe(400);

    // Em Pausado: Avaliação e Favorito continuam permitidos
    const pausedRes = await patchBook(book.id, {
      readingStatus: 'pausado',
      ratingHalfStars: 7,
      isFavorite: true,
    });
    expect(pausedRes.status).toBe(200);
    const paused = ((await pausedRes.json()) as { book: Book }).book;
    expect(paused.readingStatus).toBe('pausado');
    expect(paused.ratingHalfStars).toBe(7);
    expect(paused.isFavorite).toBe(true);

    // Em Abandonado: Avaliação permitida, Favorito rejeitado, 6 códigos canônicos aceitos e inválido rejeitado
    const abRes = await patchBook(book.id, {
      readingStatus: 'abandonado',
      abandonmentReason: 'escrita_ou_ritmo',
      abandonmentNote: '  Ritmo muito lento para mim agora. ',
      ratingHalfStars: 4,
    });
    expect(abRes.status).toBe(200);
    const abBook = ((await abRes.json()) as { book: Book }).book;
    expect(abBook.readingStatus).toBe('abandonado');
    expect(abBook.isFavorite).toBe(false);
    expect(abBook.ratingHalfStars).toBe(4);
    expect(abBook.abandonmentReason).toBe('escrita_ou_ritmo');
    expect(abBook.abandonmentNote).toBe('Ritmo muito lento para mim agora.');

    expect((await patchBook(book.id, { isFavorite: true })).status).toBe(400);
    expect((await patchBook(book.id, { abandonmentReason: 'motivo_invalido' })).status).toBe(400);

    // Testa todos os 6 códigos canônicos
    for (const reason of [
      'nao_me_prendeu',
      'escrita_ou_ritmo',
      'nao_e_meu_estilo',
      'gatilho_ou_tema_pesado',
      'momento_errado',
      'outro',
    ]) {
      const r = await patchBook(book.id, { abandonmentReason: reason });
      expect(r.status).toBe(200);
      expect(((await r.json()) as { book: Book }).book.abandonmentReason).toBe(reason);
    }
  });

  it('aplica regras de datas sugeridas/editáveis e preservação de dados em todas as transições de Estado de leitura', async () => {
    const { createBook, patchBook } = await setupAuthenticated();

    const createRes = await createBook({
      title: 'Cem Anos de Solidão',
      authors: ['Gabriel García Márquez'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'nao_iniciado',
      totalPages: 400,
    });
    expect(createRes.status).toBe(201);
    const { book } = (await createRes.json()) as { book: Book };

    // 1. Não iniciado -> Lendo: sugere startedAt = hoje (formato YYYY-MM-DD) quando vazio
    const toLendoRes = await patchBook(book.id, { readingStatus: 'lendo' });
    expect(toLendoRes.status).toBe(200);
    const lendoBook = ((await toLendoRes.json()) as { book: Book }).book;
    expect(lendoBook.readingStatus).toBe('lendo');
    expect(lendoBook.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(lendoBook.ownershipStatus).toBe('no_acervo');

    // Datas inválidas são rejeitadas; datas válidas podem ser editadas e removidas
    expect((await patchBook(book.id, { startedAt: '2026-02-30' })).status).toBe(400);
    expect((await patchBook(book.id, { startedAt: '14/12/2026' })).status).toBe(400);

    const editStartRes = await patchBook(book.id, { startedAt: '2026-01-10' });
    expect(editStartRes.status).toBe(200);
    expect(((await editStartRes.json()) as { book: Book }).book.startedAt).toBe('2026-01-10');

    const clearStartRes = await patchBook(book.id, { startedAt: null });
    expect(clearStartRes.status).toBe(200);
    expect(((await clearStartRes.json()) as { book: Book }).book.startedAt).toBeNull();

    // Restaura startedAt, registra progresso, avaliação e favorito
    await patchBook(book.id, {
      startedAt: '2026-01-10',
      currentPage: 160,
      ratingHalfStars: 9,
      impressionText: 'Realismo mágico inesquecível.',
      isFavorite: true,
    });

    // 2. Lendo -> Lido: sugere finishedAt = hoje, ajusta progresso para 100% e currentPage = totalPages
    const toLidoRes = await patchBook(book.id, { readingStatus: 'lido' });
    expect(toLidoRes.status).toBe(200);
    const lidoBook = ((await toLidoRes.json()) as { book: Book }).book;
    expect(lidoBook.readingStatus).toBe('lido');
    expect(lidoBook.progressPercent).toBe(100);
    expect(lidoBook.currentPage).toBe(400);
    expect(lidoBook.finishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(lidoBook.startedAt).toBe('2026-01-10');
    expect(lidoBook.ratingHalfStars).toBe(9);
    expect(lidoBook.impressionText).toBe('Realismo mágico inesquecível.');
    expect(lidoBook.isFavorite).toBe(true);

    // finishedAt pode ser editado e removido
    const editFinishRes = await patchBook(book.id, { finishedAt: '2026-02-01' });
    expect(((await editFinishRes.json()) as { book: Book }).book.finishedAt).toBe('2026-02-01');

    // 3. Lido -> Lendo (releitura): preserva Avaliação e Favorito, zera progresso para 0% (currentPage = 0), mantém startedAt existente para sugestão na UI
    const rereadRes = await patchBook(book.id, { readingStatus: 'lendo' });
    expect(rereadRes.status).toBe(200);
    const rereadBook = ((await rereadRes.json()) as { book: Book }).book;
    expect(rereadBook.readingStatus).toBe('lendo');
    expect(rereadBook.progressPercent).toBe(0);
    expect(rereadBook.currentPage).toBe(0);
    expect(rereadBook.ratingHalfStars).toBe(9);
    expect(rereadBook.impressionText).toBe('Realismo mágico inesquecível.');
    expect(rereadBook.isFavorite).toBe(true);
    expect(rereadBook.startedAt).toBe('2026-01-10');

    // Avança na releitura para 45% (página 180)
    await patchBook(book.id, { currentPage: 180 });

    // 4. Lendo -> Abandonado: preserva progresso (180 / 45%), remove Favorito, preserva Avaliação e grava Motivo de abandono
    const toAbandonRes = await patchBook(book.id, {
      readingStatus: 'abandonado',
      abandonmentReason: 'momento_errado',
      abandonmentNote: 'Quero retomar nas férias.',
    });
    expect(toAbandonRes.status).toBe(200);
    const abandonedBook = ((await toAbandonRes.json()) as { book: Book }).book;
    expect(abandonedBook.readingStatus).toBe('abandonado');
    expect(abandonedBook.progressPercent).toBe(45);
    expect(abandonedBook.currentPage).toBe(180);
    expect(abandonedBook.isFavorite).toBe(false);
    expect(abandonedBook.ratingHalfStars).toBe(9);
    expect(abandonedBook.impressionText).toBe('Realismo mágico inesquecível.');
    expect(abandonedBook.abandonmentReason).toBe('momento_errado');
    expect(abandonedBook.abandonmentNote).toBe('Quero retomar nas férias.');

    // 5. Abandonado -> Lendo (segunda chance): preserva progresso (180 / 45%) e limpa Motivo de abandono
    const resumeRes = await patchBook(book.id, { readingStatus: 'lendo' });
    expect(resumeRes.status).toBe(200);
    const resumedBook = ((await resumeRes.json()) as { book: Book }).book;
    expect(resumedBook.readingStatus).toBe('lendo');
    expect(resumedBook.progressPercent).toBe(45);
    expect(resumedBook.currentPage).toBe(180);
    expect(resumedBook.abandonmentReason).toBeNull();
    expect(resumedBook.abandonmentNote).toBeNull();

    // Marca favorito novamente para testar limpeza no retorno a Não iniciado
    await patchBook(book.id, { isFavorite: true });

    // 6. Qualquer -> Não iniciado: limpa Avaliação, Favorito e zera progresso
    const resetRes = await patchBook(book.id, { readingStatus: 'nao_iniciado' });
    expect(resetRes.status).toBe(200);
    const resetBook = ((await resetRes.json()) as { book: Book }).book;
    expect(resetBook.readingStatus).toBe('nao_iniciado');
    expect(resetBook.progressPercent).toBe(0);
    expect(resetBook.currentPage).toBeNull();
    expect(resetBook.ratingHalfStars).toBeNull();
    expect(resetBook.impressionText).toBeNull();
    expect(resetBook.isFavorite).toBe(false);
    expect(resetBook.abandonmentReason).toBeNull();
    expect(resetBook.abandonmentNote).toBeNull();

    // Livro sem totalPages indo para Lido e depois Lendo -> currentPage permanece null
    const noPagesRes = await createBook({
      title: 'Livro Sem Páginas',
      authors: ['Autora'],
      readingStatus: 'lendo',
    });
    const { book: noPagesBook } = (await noPagesRes.json()) as { book: Book };

    const noPagesLido = ((await (await patchBook(noPagesBook.id, { readingStatus: 'lido' })).json()) as {
      book: Book;
    }).book;
    expect(noPagesLido.progressPercent).toBe(100);
    expect(noPagesLido.currentPage).toBeNull();

    const noPagesReread = (
      (await (await patchBook(noPagesBook.id, { readingStatus: 'lendo' })).json()) as {
        book: Book;
      }
    ).book;
    expect(noPagesReread.progressPercent).toBe(0);
    expect(noPagesReread.currentPage).toBeNull();

    // Não permite gravar progresso > 0 combinado com transição para Não iniciado
    const badCombinedReset = await patchBook(noPagesBook.id, {
      readingStatus: 'nao_iniciado',
      progressPercent: 50,
    });
    expect(badCombinedReset.status).toBe(400);

    // Transição que preserva progresso combinada com alteração/remoção de totalPages ressincroniza currentPage
    const syncBookRes = await createBook({
      title: 'Livro Sincronizado',
      authors: ['Autora'],
      readingStatus: 'lendo',
      totalPages: 400,
      currentPage: 200,
    });
    const { book: syncBook } = (await syncBookRes.json()) as { book: Book };

    const pauseRescaled = (
      (await (await patchBook(syncBook.id, { readingStatus: 'pausado', totalPages: 200 })).json()) as {
        book: Book;
      }
    ).book;
    expect(pauseRescaled.progressPercent).toBe(50);
    expect(pauseRescaled.currentPage).toBe(100);

    const abandonClearedTotal = (
      (await (await patchBook(syncBook.id, { readingStatus: 'abandonado', totalPages: null })).json()) as {
        book: Book;
      }
    ).book;
    expect(abandonClearedTotal.progressPercent).toBe(50);
    expect(abandonClearedTotal.currentPage).toBeNull();
  });
});
