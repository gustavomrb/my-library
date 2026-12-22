import crypto from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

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

async function seedBook(
  page: Page,
  body: Record<string, unknown>,
): Promise<{ id: string }> {
  const res = await page.request.post('/api/books', {
    data: {
      id: crypto.randomUUID(),
      ...body,
    },
  });
  expect(res.ok()).toBe(true);
  const payload = (await res.json()) as { book: { id: string } };
  return payload.book;
}

async function navigateTo(page: Page, label: 'Início' | 'Biblioteca' | 'Recomendações') {
  const desktopNav = page.getByRole('navigation', { name: 'Navegação principal' });
  if (await desktopNav.isVisible()) {
    await desktopNav.getByRole('link', { name: label }).click();
  } else {
    const mobileNav = page.getByRole('navigation', { name: 'Navegação inferior' });
    await mobileNav.getByRole('link', { name: label }).click();
  }
}

async function navigateToAddBook(page: Page) {
  const desktopAside = page.getByRole('complementary', { name: 'Barra lateral' });
  if (await desktopAside.isVisible()) {
    await desktopAside.getByRole('link', { name: 'Adicionar Livro' }).click();
  } else {
    await page.getByRole('link', { name: 'Adicionar Livro' }).last().click();
  }
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('navegação completa offline via IndexedDB, mutações no outbox FIFO, avisos em ações online-only e sincronização ao reconectar', async ({
  page,
  context,
}) => {
  await signIn(page);

  // 1. Prepara dados iniciais online (3 Livros com sinal + 1 leva de Recomendações em cache)
  const readingBook = await seedBook(page, {
    title: 'O Hobbit',
    authors: ['J.R.R. Tolkien'],
    language: 'pt',
    totalPages: 200,
    ownershipStatus: 'no_acervo',
    readingStatus: 'lendo',
    currentPage: 40,
    progressPercent: 20,
    coverUrl: 'https://books.googleusercontent.com/fake-hobbit.jpg',
    coverSource: 'external',
  });
  await seedBook(page, {
    title: 'Duna',
    authors: ['Frank Herbert'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
    ratingHalfStars: 10,
    isFavorite: true,
  });
  await seedBook(page, {
    title: 'Piranesi',
    authors: ['Susanna Clarke'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
    ratingHalfStars: 9,
  });

  // Gera uma leva de Recomendações online para popular o cache no IndexedDB
  await page.goto('/recomendacoes');
  await page.getByRole('button', { name: 'Gerar Recomendações' }).first().click();
  await expect(page.getByRole('heading', { name: 'Circe' })).toBeVisible();

  // Visita Início online para garantir o espelho completo no IndexedDB
  await navigateTo(page, 'Início');
  await expect(page.getByText('O Hobbit').first()).toBeVisible();

  // 2. Desconecta a rede (modo offline)
  await context.setOffline(true);
  await expect(page.getByTestId('sync-status-indicator')).toContainText('Modo offline');

  // 3. Recomendações offline: exibe aviso calmo mas preserva a última leva em cache
  await navigateTo(page, 'Recomendações');
  await expect(
    page.getByText(/Você está sem conexão\. Gerar novas Recomendações precisa de internet/),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Circe' })).toBeVisible();

  // 4. Adicionar Livro offline: aviso calmo na busca externa + cadastro manual funciona no outbox
  await navigateToAddBook(page);
  await expect(
    page.getByText(/Você está sem conexão\. A busca externa e a consulta de ISBN precisam de internet/),
  ).toBeVisible();

  await page.getByRole('button', { name: /Cadastrar manualmente/ }).click();
  await page.getByLabel(/^Título/).fill('Livro Criado Offline');
  await page.getByLabel('Autor', { exact: true }).fill('Autora Offline');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();

  await expect(page).toHaveURL(/\/livros\//);
  await expect(page.getByRole('heading', { name: 'Livro Criado Offline' })).toBeVisible();
  await expect(page.getByTestId('sync-status-indicator')).toContainText('1 alteração pendente');

  // 5. Biblioteca offline: cria uma Prateleira e navega até o Livro "O Hobbit"
  await navigateTo(page, 'Biblioteca');
  await expect(page.getByText('Livro Criado Offline').first()).toBeVisible();
  await expect(page.getByText('O Hobbit').first()).toBeVisible();

  await page.getByRole('tab', { name: /Prateleiras/ }).click();
  await page.getByRole('button', { name: 'Nova Prateleira' }).click();
  await page.getByLabel('Nome da Prateleira').fill('Leituras Offline');
  await page.getByRole('button', { name: 'Criar Prateleira' }).click();
  await expect(page.getByRole('heading', { name: 'Leituras Offline' })).toBeVisible();

  // 6. Abre "O Hobbit" offline: atualiza Progresso, marca Favorito, cria Anotação e testa modal de capa offline
  await page.getByRole('tab', { name: /Todos/ }).click();
  await page.getByRole('link', { name: /O Hobbit/ }).first().click();
  await expect(page.getByRole('heading', { name: 'O Hobbit' })).toBeVisible();

  // Modal "Trocar capa" offline: aviso calmo, upload desabilitado, capa tipográfica disponível
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Trocar capa' }).click();
  const coverDialog = page.getByRole('dialog', { name: 'Trocar capa' });
  await expect(coverDialog).toBeVisible();
  await expect(
    coverDialog.getByText(/Buscar capas externas ou enviar foto precisa de internet/),
  ).toBeVisible();
  await expect(coverDialog.getByRole('button', { name: 'Escolher imagem' })).toBeDisabled();
  await expect(coverDialog.getByRole('button', { name: 'Usar capa tipográfica' })).toBeEnabled();
  await coverDialog.getByRole('button', { name: 'Usar capa tipográfica' }).click();
  await expect(coverDialog).toBeHidden();

  // Atualiza Progresso de leitura para página 100 (50%)
  await page.getByRole('button', { name: /Progresso/ }).click();
  const progressDialog = page.getByRole('dialog', { name: 'Atualizar Progresso de leitura' });
  await expect(progressDialog).toBeVisible();
  await progressDialog.getByLabel('Página atual').fill('100');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(progressDialog).toBeHidden();
  await expect(page.getByText('Página 100 de 200 (50%)')).toBeVisible();

  // Marca como Favorito
  const favButton = page.getByRole('button', { name: 'Favorito', exact: true }).first();
  await favButton.click();
  await expect(favButton).toHaveAttribute('aria-pressed', 'true');

  // Cria uma Anotação offline
  await page.getByRole('button', { name: 'Anotar' }).click();
  const noteDialog = page.getByRole('dialog', { name: 'Nova Anotação' });
  await noteDialog.getByLabel('Texto da Anotação').fill('Anotação registrada sem conexão.');
  await noteDialog.getByRole('button', { name: 'Salvar Anotação' }).click();
  await expect(noteDialog).toBeHidden();
  await page.getByRole('tab', { name: /Anotações/ }).click();
  await expect(page.getByText('Anotação registrada sem conexão.')).toBeVisible();

  // Indicador mostra múltiplas alterações pendentes no outbox
  await expect(page.getByTestId('sync-status-indicator')).toContainText('alterações pendentes');

  // 7. Reconecta e aguarda drenagem automática do outbox FIFO
  await context.setOffline(false);
  await expect(page.getByTestId('sync-status-indicator')).toBeHidden({ timeout: 15_000 });

  // 8. Valida diretamente no servidor via GET /api/bootstrap que todas as mutações sincronizaram
  const serverBootstrapRes = await page.request.get('/api/bootstrap');
  expect(serverBootstrapRes.ok()).toBe(true);
  const serverData = (await serverBootstrapRes.json()) as {
    books: Array<{
      id: string;
      title: string;
      currentPage: number | null;
      progressPercent: number;
      isFavorite: boolean;
      coverSource: string;
    }>;
    notes: Array<{ bookId: string; content: string }>;
    shelves: Array<{ name: string }>;
  };

  expect(serverData.books.some((b) => b.title === 'Livro Criado Offline')).toBe(true);
  const syncedHobbit = serverData.books.find((b) => b.id === readingBook.id);
  expect(syncedHobbit).toMatchObject({
    currentPage: 100,
    progressPercent: 50,
    isFavorite: true,
    coverSource: 'typographic',
  });
  expect(
    serverData.notes.some(
      (n) => n.bookId === readingBook.id && n.content === 'Anotação registrada sem conexão.',
    ),
  ).toBe(true);
  expect(serverData.shelves.some((s) => s.name === 'Leituras Offline')).toBe(true);

  // Recarrega a página para confirmar persistência fim a fim
  await page.reload();
  await expect(page.getByRole('heading', { name: 'O Hobbit' })).toBeVisible();
  await expect(page.getByText('Página 100 de 200 (50%)')).toBeVisible();
});
