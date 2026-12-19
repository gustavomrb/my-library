import { describe, expect, it } from 'vitest';
import type { Book } from '../../src/shared/books';
import { summarizePagesRead } from '../../src/shared/pages-read';

let nextId = 1;
function book(overrides: Partial<Book>): Book {
  return {
    id: `book-${nextId++}`,
    title: 'Livro',
    authors: ['Autora'],
    isbn: null,
    language: null,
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
    ...overrides,
  };
}

describe('summarizePagesRead', () => {
  it('conta todas as páginas de um Livro Lido', () => {
    const summary = summarizePagesRead([
      book({ readingStatus: 'lido', totalPages: 412, currentPage: 412, progressPercent: 100 }),
    ]);

    expect(summary.pagesRead).toBe(412);
  });

  it('conta a página atual de Lendo, Pausado e Abandonado, ignora Não iniciado e independe de Formato', () => {
    const summary = summarizePagesRead([
      book({ readingStatus: 'lendo', totalPages: 300, currentPage: 120, formats: ['audiobook'] }),
      book({ readingStatus: 'pausado', totalPages: 250, currentPage: 80 }),
      book({ readingStatus: 'abandonado', totalPages: 400, currentPage: 50 }),
      book({ readingStatus: 'nao_iniciado', totalPages: 500, currentPage: 99 }),
    ]);

    expect(summary.pagesRead).toBe(250);
  });

  it('calcula escala (Acervo + iniciados fora dele), falta em Lendo/Pausado e ainda não lidas', () => {
    const summary = summarizePagesRead([
      // No acervo, lido: 400 lidas, 400 escala
      book({ ownershipStatus: 'no_acervo', readingStatus: 'lido', totalPages: 400 }),
      // Não possuo, lido (emprestado): 300 lidas, 300 escala
      book({ ownershipStatus: 'nao_possuo', readingStatus: 'lido', totalPages: 300 }),
      // Lista de desejos, lendo: 50 lidas, 250 faltam, 300 escala
      book({ ownershipStatus: 'lista_de_desejos', readingStatus: 'lendo', totalPages: 300, currentPage: 50 }),
      // No acervo, pausado: 100 lidas, 100 faltam, 200 escala
      book({ ownershipStatus: 'no_acervo', readingStatus: 'pausado', totalPages: 200, currentPage: 100 }),
      // No acervo, abandonado: 40 lidas, 0 faltam em andamento, 240 escala (200 vão para ainda não lidas)
      book({ ownershipStatus: 'no_acervo', readingStatus: 'abandonado', totalPages: 240, currentPage: 40 }),
      // No acervo, não iniciado: 0 lidas, 0 faltam em andamento, 500 escala (500 ainda não lidas)
      book({ ownershipStatus: 'no_acervo', readingStatus: 'nao_iniciado', totalPages: 500 }),
      // Lista de desejos, não iniciado: fora do escopo
      book({ ownershipStatus: 'lista_de_desejos', readingStatus: 'nao_iniciado', totalPages: 600 }),
      // Não possuo, não iniciado: fora do escopo
      book({ ownershipStatus: 'nao_possuo', readingStatus: 'nao_iniciado', totalPages: 350 }),
    ]);

    expect(summary.pagesRead).toBe(890);
    expect(summary.inProgressRemainingPages).toBe(350);
    expect(summary.totalMeasuredPages).toBe(1940);
    expect(summary.unreadPages).toBe(700);
  });

  it('lista como excluídos apenas Livros do escopo sem total de páginas', () => {
    const acervoSemPaginas = book({
      title: 'Acervo sem páginas',
      ownershipStatus: 'no_acervo',
      readingStatus: 'nao_iniciado',
      totalPages: null,
    });
    const lidoSemPaginas = book({
      title: 'Emprestado lido sem páginas',
      ownershipStatus: 'nao_possuo',
      readingStatus: 'lido',
      totalPages: null,
    });
    const desejoSemPaginas = book({
      title: 'Desejo não iniciado sem páginas',
      ownershipStatus: 'lista_de_desejos',
      readingStatus: 'nao_iniciado',
      totalPages: null,
    });
    const medido = book({
      title: 'Medido',
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      totalPages: 200,
    });

    const summary = summarizePagesRead([
      acervoSemPaginas,
      lidoSemPaginas,
      desejoSemPaginas,
      medido,
    ]);

    expect(summary.pagesRead).toBe(200);
    expect(summary.totalMeasuredPages).toBe(200);
    expect(summary.excludedBooks.map((b) => b.id)).toEqual([
      acervoSemPaginas.id,
      lidoSemPaginas.id,
    ]);
  });

  it('diminui o total quando um Livro Lido volta para Lendo (releitura)', () => {
    const before = summarizePagesRead([
      book({ readingStatus: 'lido', totalPages: 412, currentPage: 412 }),
    ]);
    const after = summarizePagesRead([
      book({ readingStatus: 'lendo', totalPages: 412, currentPage: 0 }),
    ]);

    expect(before.pagesRead).toBe(412);
    expect(before.inProgressRemainingPages).toBe(0);
    expect(after.pagesRead).toBe(0);
    expect(after.inProgressRemainingPages).toBe(412);
    expect(after.totalMeasuredPages).toBe(412);
  });

  it('retorna zeros para Biblioteca vazia', () => {
    expect(summarizePagesRead([])).toEqual({
      pagesRead: 0,
      inProgressRemainingPages: 0,
      totalMeasuredPages: 0,
      unreadPages: 0,
      excludedBooks: [],
    });
  });
});
