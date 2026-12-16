import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { LibraryExportPayload } from '@shared/export';

const API_ORIGIN = 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha').fill(INITIAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('exporta JSON completo da Biblioteca em /configuracoes quando online e exibe aviso calmo quando offline', async ({
  page,
  context,
}) => {
  await signIn(page);

  const shelfId = crypto.randomUUID();
  const bookId = crypto.randomUUID();
  const noteId = crypto.randomUUID();

  // Popula todas as 7 entidades de domínio
  expect(
    (
      await page.request.post('/api/shelves', {
        data: { id: shelfId, name: 'Leituras de Inverno' },
      })
    ).status(),
  ).toBe(201);

  expect(
    (
      await page.request.post('/api/books', {
        data: {
          id: bookId,
          title: 'O Nome do Vento',
          authors: ['Patrick Rothfuss'],
          language: 'pt',
          totalPages: 656,
          formats: ['fisico', 'ebook'],
          genres: ['Fantasia'],
          ownershipStatus: 'no_acervo',
          readingStatus: 'lido',
          currentPage: 656,
          progressPercent: 100,
          ratingHalfStars: 10,
          impressionText: 'Uma leitura inesquecível.',
          isFavorite: true,
          shelfIds: [shelfId],
          seriesName: 'A Crônica do Matador do Rei',
          seriesVolume: 1,
          seriesKnownVolumes: [{ title: 'O Temor do Sábio', volumeNumber: 2 }],
        },
      })
    ).status(),
  ).toBe(201);

  expect(
    (
      await page.request.post(`/api/books/${bookId}/notes`, {
        data: {
          id: noteId,
          type: 'citacao',
          content: 'Era uma noite de silêncio em três partes.',
          progressRefPage: 12,
        },
      })
    ).status(),
  ).toBe(201);

  expect(
    (
      await page.request.post('/api/recommendations/dismiss', {
        data: {
          title: 'Livro Dispensado E2E',
          authors: ['Autor Teste'],
        },
      })
    ).status(),
  ).toBe(200);

  await page.goto('/configuracoes');
  await expect(page.getByRole('heading', { name: 'Exportar Biblioteca (JSON)' })).toBeVisible();

  // 1. Download online
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar Biblioteca (JSON)' }).click(),
  ]);

  expect(download.suggestedFilename()).toMatch(
    /^biblioteca-pessoal-\d{4}-\d{2}-\d{2}\.json$/,
  );

  const filePath = await download.path();
  expect(filePath).toBeTruthy();
  const rawJson = await fs.readFile(filePath!, 'utf-8');
  const exported = JSON.parse(rawJson) as LibraryExportPayload;

  expect(exported.schemaVersion).toBe(1);
  expect(Number.isNaN(Date.parse(exported.exportedAt))).toBe(false);
  expect(exported.books).toHaveLength(1);
  expect(exported.books[0]).toMatchObject({
    id: bookId,
    title: 'O Nome do Vento',
    authors: ['Patrick Rothfuss'],
    ratingHalfStars: 10,
    isFavorite: true,
    impressionText: 'Uma leitura inesquecível.',
  });
  expect(exported.notes).toHaveLength(1);
  expect(exported.notes[0]).toMatchObject({
    id: noteId,
    bookId,
    type: 'citacao',
    content: 'Era uma noite de silêncio em três partes.',
    progressRefPage: 12,
  });
  expect(exported.shelves).toHaveLength(1);
  expect(exported.shelves[0]).toMatchObject({ id: shelfId, name: 'Leituras de Inverno' });
  expect(exported.bookShelves).toHaveLength(1);
  expect(exported.bookShelves[0]).toMatchObject({ bookId, shelfId });
  expect(exported.series).toHaveLength(1);
  expect(exported.series[0]?.name).toBe('A Crônica do Matador do Rei');
  expect(exported.seriesKnownVolumes).toHaveLength(1);
  expect(exported.seriesKnownVolumes[0]).toMatchObject({
    title: 'O Temor do Sábio',
    volumeNumber: 2,
  });
  expect(exported.dismissedRecommendations).toHaveLength(1);
  expect(exported.dismissedRecommendations[0]).toMatchObject({
    title: 'Livro Dispensado E2E',
    authors: ['Autor Teste'],
  });

  await expect(page.getByRole('status')).toContainText('Exportação concluída');

  // 2. Comportamento offline: exibe aviso calmo sem erro técnico
  await context.setOffline(true);
  const offlineNotice = page.getByText(
    /Você está sem conexão\. A exportação da Biblioteca em JSON exige conexão com a internet\./,
  );
  await expect(offlineNotice).toBeVisible();

  await page.getByRole('button', { name: 'Exportar Biblioteca (JSON)' }).click();
  await expect(offlineNotice).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  // 3. Volta online: aviso offline desaparece
  await context.setOffline(false);
  await expect(offlineNotice).toBeHidden();
});
