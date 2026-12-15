import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '@server/app.js';
import { seedUser } from '@server/cli/seed-user.js';
import type { Book, BootstrapResponse } from '@shared/books.js';
import type { DeleteNoteResponse, Note, NoteResponse } from '@shared/notes.js';
import { createTestDatabase, type TestDatabaseHandle } from './helpers/test-db.js';

const TEST_ENV = {
  allowedEmail: 'leitora@exemplo.com',
  authSecret: 'test-secret-with-more-than-32-characters-1234',
  authUrl: 'http://localhost:5173',
};

describe('API de Anotações vinculadas a Livros', () => {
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

  async function createBook(
    app: ReturnType<typeof createApp>,
    cookie: string,
    payload: Record<string, unknown>,
  ): Promise<Book> {
    const res = await app.request('/api/books', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(payload),
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { book: Book }).book;
  }

  it('cria Anotações em qualquer Estado de leitura ou Situação de posse com UUID do cliente, tipo padrão e referência opcional, retornando ordenadas em GET /api/bootstrap', async () => {
    const { app, cookie } = await setupAuthenticated();

    const unauthPost = await app.request(`/api/books/${crypto.randomUUID()}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'Sem sessão' }),
    });
    expect(unauthPost.status).toBe(401);

    const initialBootstrapRes = await app.request('/api/bootstrap', {
      headers: { cookie },
    });
    expect(initialBootstrapRes.status).toBe(200);
    const initialBootstrap = (await initialBootstrapRes.json()) as BootstrapResponse;
    expect(initialBootstrap.notes).toEqual([]);

    // Cria Livros em diferentes Estados de leitura e Situações de posse
    const listaDesejosBook = await createBook(app, cookie, {
      title: 'A Casa dos Espíritos',
      authors: ['Isabel Allende'],
      ownershipStatus: 'lista_de_desejos',
      readingStatus: 'nao_iniciado',
    });

    const readingBook = await createBook(app, cookie, {
      title: 'Pachinko',
      authors: ['Min Jin Lee'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 528,
      currentPage: 132,
    });

    // Validações de erro (bookId inválido / inexistente / corpo inválido)
    const invalidBookIdRes = await app.request('/api/books/nao-uuid/notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Texto válido' }),
    });
    expect(invalidBookIdRes.status).toBe(400);

    const missingBookRes = await app.request(`/api/books/${crypto.randomUUID()}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Livro inexistente' }),
    });
    expect(missingBookRes.status).toBe(404);

    const emptyContentRes = await app.request(`/api/books/${readingBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: '   ' }),
    });
    expect(emptyContentRes.status).toBe(400);

    const invalidTypeRes = await app.request(`/api/books/${readingBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Texto', type: 'resenha' }),
    });
    expect(invalidTypeRes.status).toBe(400);

    const invalidPercentRes = await app.request(`/api/books/${readingBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Texto', progressRefPercent: 105 }),
    });
    expect(invalidPercentRes.status).toBe(400);

    const bothRefsRes = await app.request(`/api/books/${readingBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Texto', progressRefPage: 50, progressRefPercent: 20 }),
    });
    expect(bothRefsRes.status).toBe(400);

    // 1. Anotação em Lista de desejos / Não iniciado (tipo padrão = pensamento, sem referência)
    const note1Id = crypto.randomUUID();
    const note1Res = await app.request(`/api/books/${listaDesejosBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: note1Id,
        content: '  Quero ler nas férias de julho.  ',
        createdAt: '2026-07-01T10:00:00.000Z',
        updatedAt: '2026-07-01T10:00:00.000Z',
      }),
    });
    expect(note1Res.status).toBe(201);
    const { note: note1 } = (await note1Res.json()) as NoteResponse;
    expect(note1).toMatchObject({
      id: note1Id,
      bookId: listaDesejosBook.id,
      type: 'pensamento',
      content: 'Quero ler nas férias de julho.',
      progressRefPage: null,
      progressRefPercent: null,
      createdAt: '2026-07-01T10:00:00.000Z',
    });

    // Reenvio idempotente com mesmo UUID e mesmo Livro retorna 200 sem duplicar
    const retryNote1Res = await app.request(`/api/books/${listaDesejosBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: note1Id,
        content: 'Outro texto ignorado na idempotência',
      }),
    });
    expect(retryNote1Res.status).toBe(200);
    const { note: retriedNote1 } = (await retryNote1Res.json()) as NoteResponse;
    expect(retriedNote1.content).toBe('Quero ler nas férias de julho.');

    // Mesmo UUID enviado para outro Livro retorna 409
    const conflictingBookRes = await app.request(`/api/books/${readingBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: note1Id,
        content: 'Conflito de livro',
      }),
    });
    expect(conflictingBookRes.status).toBe(409);

    // 2. Anotação do tipo Citação com referência de página
    const note2Id = crypto.randomUUID();
    const note2Res = await app.request(`/api/books/${readingBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        id: note2Id,
        type: 'citacao',
        content: 'A história nos falhou, mas não importa.',
        progressRefPage: 132,
        createdAt: '2026-07-02T14:30:00.000Z',
        updatedAt: '2026-07-02T14:30:00.000Z',
      }),
    });
    expect(note2Res.status).toBe(201);
    const { note: note2 } = (await note2Res.json()) as NoteResponse;
    expect(note2).toMatchObject({
      id: note2Id,
      bookId: readingBook.id,
      type: 'citacao',
      content: 'A história nos falhou, mas não importa.',
      progressRefPage: 132,
      progressRefPercent: null,
    });

    // 3. Anotação mais recente com referência de percentual
    const note3Res = await app.request(`/api/books/${readingBook.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        type: 'pensamento',
        content: 'A construção familiar atravessa gerações com muita delicadeza.',
        progressRefPercent: 35,
        createdAt: '2026-07-03T18:00:00.000Z',
        updatedAt: '2026-07-03T18:00:00.000Z',
      }),
    });
    expect(note3Res.status).toBe(201);
    const { note: note3 } = (await note3Res.json()) as NoteResponse;
    expect(note3.progressRefPercent).toBe(35);
    expect(note3.progressRefPage).toBeNull();

    // GET /api/bootstrap retorna todas as Anotações ordenadas da mais recente para a mais antiga
    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    expect(bootstrapRes.status).toBe(200);
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.notes.map((item: Note) => item.id)).toEqual([note3.id, note2.id, note1.id]);
  });

  it('edita Anotação com política last-write-wins (PATCH /api/notes/:id) e exclui livremente (DELETE /api/notes/:id)', async () => {
    const { app, cookie } = await setupAuthenticated();

    const unauthPatch = await app.request(`/api/notes/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'Sem sessão' }),
    });
    expect(unauthPatch.status).toBe(401);

    const unauthDelete = await app.request(`/api/notes/${crypto.randomUUID()}`, {
      method: 'DELETE',
    });
    expect(unauthDelete.status).toBe(401);

    const book = await createBook(app, cookie, {
      title: 'A Hora da Estrela',
      authors: ['Clarice Lispector'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 88,
      currentPage: 44,
    });

    const createRes = await app.request(`/api/books/${book.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        type: 'pensamento',
        content: 'Primeira versão do pensamento',
        progressRefPage: 44,
        createdAt: '2026-07-05T10:00:00.000Z',
        updatedAt: '2026-07-05T10:00:00.000Z',
      }),
    });
    expect(createRes.status).toBe(201);
    const { note } = (await createRes.json()) as NoteResponse;

    // ID inválido / inexistente / corpo inválido
    const badPatchId = await app.request('/api/notes/invalido', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Editado' }),
    });
    expect(badPatchId.status).toBe(400);

    const missingPatch = await app.request(`/api/notes/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: 'Editado' }),
    });
    expect(missingPatch.status).toBe(404);

    const emptyPatch = await app.request(`/api/notes/${note.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ content: '   ' }),
    });
    expect(emptyPatch.status).toBe(400);

    const bothRefsPatch = await app.request(`/api/notes/${note.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ progressRefPage: 44, progressRefPercent: 50 }),
    });
    expect(bothRefsPatch.status).toBe(400);

    // Edita texto, muda tipo para citacao e troca referência para percentual (limpando página automaticamente)
    const patchRes = await app.request(`/api/notes/${note.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        type: 'citacao',
        content: 'Enquanto eu tiver perguntas e não houver resposta continuarei a escrever.',
        progressRefPercent: 50,
        updatedAt: '2026-07-05T12:00:00.000Z',
      }),
    });
    expect(patchRes.status).toBe(200);
    const { note: patched } = (await patchRes.json()) as NoteResponse;
    expect(patched).toMatchObject({
      id: note.id,
      bookId: book.id,
      type: 'citacao',
      content: 'Enquanto eu tiver perguntas e não houver resposta continuarei a escrever.',
      progressRefPage: null,
      progressRefPercent: 50,
      createdAt: '2026-07-05T10:00:00.000Z',
      updatedAt: '2026-07-05T12:00:00.000Z',
    });

    // Limpa referência completamente preservando texto e tipo
    const clearRefRes = await app.request(`/api/notes/${note.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        progressRefPercent: null,
        updatedAt: '2026-07-05T13:00:00.000Z',
      }),
    });
    expect(clearRefRes.status).toBe(200);
    const { note: cleared } = (await clearRefRes.json()) as NoteResponse;
    expect(cleared).toMatchObject({
      type: 'citacao',
      content: 'Enquanto eu tiver perguntas e não houver resposta continuarei a escrever.',
      progressRefPage: null,
      progressRefPercent: null,
    });

    // Last-write-wins: updatedAt mais antigo não sobrescreve
    const stalePatchRes = await app.request(`/api/notes/${note.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        content: 'Sobrescrita obsoleta',
        updatedAt: '2026-07-05T11:00:00.000Z',
      }),
    });
    expect(stalePatchRes.status).toBe(200);
    const { note: afterStale } = (await stalePatchRes.json()) as NoteResponse;
    expect(afterStale.content).toBe(
      'Enquanto eu tiver perguntas e não houver resposta continuarei a escrever.',
    );

    // Exclui a Anotação
    const badDeleteId = await app.request('/api/notes/invalido', {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(badDeleteId.status).toBe(400);

    const deleteRes = await app.request(`/api/notes/${note.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteRes.status).toBe(200);
    const deleted = (await deleteRes.json()) as DeleteNoteResponse;
    expect(deleted.deletedId).toBe(note.id);

    // Segunda exclusão retorna 404
    const deleteAgainRes = await app.request(`/api/notes/${note.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteAgainRes.status).toBe(404);

    // Bootstrap não retorna mais a Anotação excluída
    const bootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const bootstrap = (await bootstrapRes.json()) as BootstrapResponse;
    expect(bootstrap.notes).toEqual([]);
  });

  it('preserva Anotações intactas em todas as transições de Estado de leitura e remove em cascata ao excluir o Livro', async () => {
    const { app, cookie } = await setupAuthenticated();

    const bookA = await createBook(app, cookie, {
      title: 'Torto Arado',
      authors: ['Itamar Vieira Junior'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 264,
      currentPage: 120,
      ratingHalfStars: 9,
      impressionText: 'Leitura muito envolvente',
      isFavorite: true,
    });

    const bookB = await createBook(app, cookie, {
      title: 'Circe',
      authors: ['Madeline Miller'],
      ownershipStatus: 'nao_possuo',
      readingStatus: 'lido',
    });

    const createNoteA1 = await app.request(`/api/books/${bookA.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        type: 'pensamento',
        content: 'A voz narrativa da primeira parte é hipnótica.',
        progressRefPage: 120,
        createdAt: '2026-07-10T10:00:00.000Z',
      }),
    });
    expect(createNoteA1.status).toBe(201);
    const { note: noteA1 } = (await createNoteA1.json()) as NoteResponse;

    const createNoteA2 = await app.request(`/api/books/${bookA.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        type: 'citacao',
        content: 'A terra guarda a memória de quem nela trabalha.',
        progressRefPercent: 55,
        createdAt: '2026-07-11T10:00:00.000Z',
      }),
    });
    expect(createNoteA2.status).toBe(201);
    const { note: noteA2 } = (await createNoteA2.json()) as NoteResponse;

    const createNoteB = await app.request(`/api/books/${bookB.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        type: 'pensamento',
        content: 'Anotação de outro Livro que deve permanecer após excluir bookA.',
        createdAt: '2026-07-12T10:00:00.000Z',
      }),
    });
    expect(createNoteB.status).toBe(201);
    const { note: noteB } = (await createNoteB.json()) as NoteResponse;

    // Sequência de transições de Estado de leitura no bookA
    const transitions: Array<{ readingStatus: string; abandonmentReason?: string }> = [
      { readingStatus: 'pausado' },
      { readingStatus: 'lido' },
      { readingStatus: 'lendo' }, // Lido -> Lendo (releitura)
      { readingStatus: 'abandonado', abandonmentReason: 'momento_errado' },
      { readingStatus: 'lendo' }, // Abandonado -> Lendo (segunda chance)
      { readingStatus: 'nao_iniciado' }, // Limpa avaliação/favorito/progresso, mas preserva Anotações
    ];

    for (const transition of transitions) {
      const patchBookRes = await app.request(`/api/books/${bookA.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(transition),
      });
      expect(patchBookRes.status).toBe(200);
    }

    const midBootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const midBootstrap = (await midBootstrapRes.json()) as BootstrapResponse;
    const bookANotesAfterTransitions = midBootstrap.notes.filter((n) => n.bookId === bookA.id);
    expect(bookANotesAfterTransitions.map((n) => n.id)).toEqual([noteA2.id, noteA1.id]);

    // Exclui bookA -> suas Anotações são removidas em cascata, enquanto noteB permanece intacta
    const deleteBookARes = await app.request(`/api/books/${bookA.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    expect(deleteBookARes.status).toBe(200);

    const endBootstrapRes = await app.request('/api/bootstrap', { headers: { cookie } });
    const endBootstrap = (await endBootstrapRes.json()) as BootstrapResponse;
    expect(endBootstrap.notes.map((n) => n.id)).toEqual([noteB.id]);
  });
});
