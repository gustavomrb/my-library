import { expect, test, type Page } from '@playwright/test';

const API_ORIGIN = process.env.E2E_API_ORIGIN ?? 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(INITIAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('busca textual descarta duplicata oficial e promove Obra principal acima de duplicata BR sem mesclar sinais', async ({
  page,
}) => {
  await signIn(page);

  await page.goto('/adicionar');
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('O Pequeno Príncipe');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  const resultsList = page.getByRole('list', { name: 'Resultados da busca externa' });
  const items = resultsList.locator(':scope > li');

  // Duplicata oficial (999) foi descartada; restam apenas a Obra principal e a duplicata BR não curada
  await expect(items).toHaveCount(2);
  await expect(resultsList).not.toContainText('Duplicata Oficial');
  await expect(resultsList).not.toContainText('Possível duplicata');

  // 1º card: Obra principal promovida com Média externa, votos e contagem de Edições
  const firstCard = items.nth(0);
  await expect(firstCard.getByRole('heading', { name: 'The Little Prince' })).toBeVisible();
  await expect(firstCard).toContainText('Antoine de Saint-Exupéry');
  await expect(firstCard).toContainText('4,2');
  await expect(firstCard).toContainText('3.836');
  await expect(firstCard).toContainText('656 Edições');

  // 2º card: duplicata BR permanece separada, sem Média externa mesclada e com 1 Edição
  const secondCard = items.nth(1);
  await expect(secondCard.getByRole('heading', { name: 'O Pequeno Príncipe' })).toBeVisible();
  await expect(secondCard).toContainText('Antoine de Saint-Exupéry');
  await expect(secondCard).toContainText('1 Edição');
  await expect(secondCard).not.toContainText('4,2');
  await expect(secondCard).not.toContainText('3.836');
  await expect(secondCard).not.toContainText('656 Edições');
});
