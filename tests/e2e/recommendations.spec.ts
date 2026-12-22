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

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('início a frio, geração pós-validada, sinopse expansível, ações Lista de desejos / Já li / Não tenho interesse com Desfazer, aviso de atualização e fallback calmo', async ({
  page,
}) => {
  await signIn(page);

  // 1. Início a frio com apenas 1 Livro com sinal (< 3)
  await seedBook(page, {
    title: 'Duna',
    authors: ['Frank Herbert'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
    ratingHalfStars: 10,
    isFavorite: true,
  });

  await page.goto('/recomendacoes');
  await expect(page.getByText('Falta pouco para calibrar seu gosto')).toBeVisible();
  await expect(page.getByText('1 de 3 Livros com sinal')).toBeVisible();
  await expect(page.getByRole('button', { name: /Gerar Recomendações/ })).toHaveCount(0);

  // 2. Completa 3 Livros com sinal (2 Lidos positivos + 1 Lendo) e gera Recomendações
  await seedBook(page, {
    title: 'Piranesi',
    authors: ['Susanna Clarke'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
    ratingHalfStars: 9,
  });
  await seedBook(page, {
    title: 'O Hobbit',
    authors: ['J.R.R. Tolkien'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lendo',
  });

  await page.reload();
  await expect(page.getByRole('button', { name: 'Gerar Recomendações' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Gerar Recomendações' }).first().click();

  // Bloco "Para você" (5 títulos válidos; alucinação descartada) e 2 faixas "Porque você leu"
  await expect(page.getByRole('heading', { name: 'Para você' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Circe' })).toBeVisible();
  await expect(page.getByText('Livro Inventado Pela IA')).toHaveCount(0);

  await expect(page.getByRole('heading', { name: 'Porque você leu Duna' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Porque você leu Piranesi' })).toBeVisible();

  // Média externa discreta e sinopse expansível no cartão de Circe
  const circeCard = page.locator('article[data-recommendation-card]', { hasText: 'Circe' });
  await expect(circeCard.getByText('4,6')).toBeVisible();
  await expect(circeCard.getByText(/ninfa que descobre o poder da feitiçaria/)).toHaveCount(0);
  await circeCard.getByRole('button', { name: 'Ver sinopse' }).click();
  await expect(circeCard.getByText(/ninfa que descobre o poder da feitiçaria/)).toBeVisible();
  await circeCard.getByRole('button', { name: 'Ocultar sinopse' }).click();
  await expect(circeCard.getByText(/ninfa que descobre o poder da feitiçaria/)).toHaveCount(0);

  // 3. Ação "Lista de desejos" em 1 toque -> salva na Lista de desejos e atualiza cartão
  await circeCard.getByRole('button', { name: 'Lista de desejos' }).click();
  await expect(circeCard.getByText('Salvo na Lista de desejos')).toBeVisible();
  await expect(circeCard.getByRole('link', { name: 'Abrir ficha' })).toBeVisible();

  // 4. Ação "Já li" -> modal enxuto Lido + Não possuo com Avaliação e Favorito
  const aquilesCard = page.locator('article[data-recommendation-card]', {
    hasText: 'A Canção de Aquiles',
  });
  await aquilesCard.getByRole('button', { name: 'Já li' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Estado de leitura: Lido')).toBeVisible();
  await expect(dialog.getByText('Situação de posse: Não possuo')).toBeVisible();
  await dialog.getByRole('button', { name: '4,5 estrelas' }).click();
  await dialog.getByRole('button', { name: 'Favoritar' }).click();
  await dialog.getByRole('button', { name: 'Salvar como Lido' }).click();

  await expect(aquilesCard.getByText('Registrado como Lido')).toBeVisible();
  // Novo Livro Lido dispara o aviso discreto de atualização
  await expect(
    page.getByText(/Você registrou novas leituras ou Avaliações desde esta leva/),
  ).toBeVisible();

  // 5. Ação "Não tenho interesse" -> oculta com opção Desfazer e persiste após reload
  const nomeDoVentoCard = page.locator('article[data-recommendation-card]', {
    hasText: 'O Nome do Vento',
  });
  await nomeDoVentoCard.getByRole('button', { name: 'Não tenho interesse' }).click();
  await expect(page.getByRole('heading', { name: 'O Nome do Vento' })).toHaveCount(0);
  const undoToast = page.getByTestId('floating-toast');
  await expect(undoToast.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  await undoToast.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByRole('heading', { name: 'O Nome do Vento' })).toBeVisible();

  await nomeDoVentoCard.getByRole('button', { name: 'Não tenho interesse' }).click();
  await expect(page.getByRole('heading', { name: 'O Nome do Vento' })).toHaveCount(0);
  await page.getByTestId('floating-toast').getByRole('button', { name: 'Fechar aviso' }).click();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'O Nome do Vento' })).toHaveCount(0);
  await expect(
    page
      .locator('article[data-recommendation-card]', { hasText: 'Circe' })
      .getByText('Salvo na Lista de desejos'),
  ).toBeVisible();
  await expect(
    page
      .locator('article[data-recommendation-card]', { hasText: 'A Canção de Aquiles' })
      .getByText('Registrado como Lido'),
  ).toBeVisible();

  // 6. Fallback calmo em caso de erro/cota do provedor de IA mantendo a última leva em cache
  await seedBook(page, {
    title: 'Simular Falha IA',
    authors: ['Autor Teste'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
  });
  await page.getByRole('button', { name: 'Gerar novas Recomendações' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: /limite temporário do provedor de IA/ }),
  ).toBeVisible();
  // Última leva em cache continua visível na tela
  await expect(page.getByRole('heading', { name: 'Circe' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Porque você leu Duna' })).toBeVisible();
});
