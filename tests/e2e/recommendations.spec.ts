import crypto from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const API_ORIGIN = 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(INITIAL_PASSWORD);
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
  const apiOrigin = process.env.E2E_API_ORIGIN || API_ORIGIN;
  const res = await request.post(`${apiOrigin}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('início a frio, geração pós-validada, sinopse expansível, Escolher Edição em Lista de desejos e Já li (2 etapas com volta), Não tenho interesse com Desfazer, aviso de atualização e fallback calmo', async ({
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

  // Card mantém exclusivamente as 3 ações canônicas (sem "No acervo")
  await expect(circeCard.getByRole('button', { name: 'No acervo' })).toHaveCount(0);

  // 3. Ação "Lista de desejos" abre modal direto de Escolher Edição via Hardcover workId
  const circeEditionsReq = page.waitForRequest((req) =>
    req.url().includes('/api/books/works/hardcover/hc-work-circe/editions'),
  );
  await circeCard.getByRole('button', { name: 'Lista de desejos' }).click();
  await circeEditionsReq;

  const wishlistDialog = page.getByRole('dialog');
  await expect(wishlistDialog.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await wishlistDialog.getByRole('radio', { name: /Circe \(Edição Digital\)/ }).click();
  await expect(
    wishlistDialog.getByRole('radio', { name: /Circe \(Edição Digital\)/ }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(
    wishlistDialog.getByRole('button', { name: 'Buscar esta Obra por título e Autor' }),
  ).toBeVisible();
  await wishlistDialog.getByRole('button', { name: 'Salvar na Lista de desejos' }).click();

  await expect(circeCard.getByText('Salvo na Lista de desejos')).toBeVisible();
  await expect(circeCard.getByRole('link', { name: 'Abrir ficha' })).toBeVisible();

  // Verifica que o Formato E-book foi persistido na Biblioteca
  const booksAfterCirce = (await (await page.request.get('/api/bootstrap')).json()) as {
    books: Array<{ title: string; formats: string[]; ownershipStatus: string; synopsis: string | null }>;
  };
  const savedCirce = booksAfterCirce.books.find((b) => b.title.includes('Circe'));
  expect(savedCirce).toMatchObject({
    ownershipStatus: 'lista_de_desejos',
    formats: ['ebook'],
  });
  expect(savedCirce?.synopsis).toContain('ninfa que descobre o poder da feitiçaria');

  // 4. Ação "Já li" -> modal em 2 etapas (Escolher Edição → Avaliar (Já li)) com navegação de volta
  const aquilesCard = page.locator('article[data-recommendation-card]', {
    hasText: 'A Canção de Aquiles',
  });
  const aquilesEditionsReq = page.waitForRequest((req) =>
    req.url().includes('/api/books/works/hardcover/hc-work-aquiles/editions'),
  );
  await aquilesCard.getByRole('button', { name: 'Já li' }).click();
  await aquilesEditionsReq;

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await dialog.getByRole('radio', { name: /A Canção de Aquiles \(Audiolivro\)/ }).click();
  await dialog.getByRole('button', { name: 'Continuar' }).click();

  // Etapa 2: Avaliar (Já li) com Formato Audiobook pré-preenchido
  await expect(dialog.getByRole('heading', { name: 'Avaliar (Já li)' })).toBeVisible();
  await expect(dialog.getByText('Estado de leitura: Lido')).toBeVisible();
  await expect(dialog.getByText('Situação de posse: Não possuo')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Audiobook', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Volta para Escolher Edição preservando a seleção
  await dialog.getByRole('button', { name: 'Escolher Edição' }).click();
  await expect(dialog.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(
    dialog.getByRole('radio', { name: /A Canção de Aquiles \(Audiolivro\)/ }),
  ).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Continuar' }).click();

  await dialog.getByRole('button', { name: '4,5 estrelas' }).click();
  await dialog.getByRole('button', { name: 'Favoritar' }).click();
  await dialog.getByRole('button', { name: 'Salvar como Lido' }).click();

  await expect(aquilesCard.getByText('Registrado como Lido')).toBeVisible();
  const booksAfterAquiles = (await (await page.request.get('/api/bootstrap')).json()) as {
    books: Array<{ title: string; formats: string[]; readingStatus: string; ownershipStatus: string; isFavorite: boolean; ratingHalfStars: number | null }>;
  };
  const savedAquiles = booksAfterAquiles.books.find((b) =>
    b.title.includes('A Canção de Aquiles'),
  );
  expect(savedAquiles).toMatchObject({
    ownershipStatus: 'nao_possuo',
    readingStatus: 'lido',
    formats: ['audiobook'],
    isFavorite: true,
    ratingHalfStars: 9,
  });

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

test('recomendação legada resolve via ISBN, falha externa usa fallback sem bloqueio e atalho busca Obra por título e Autor', async ({
  page,
}) => {
  await signIn(page);

  await seedBook(page, {
    title: 'Duna',
    authors: ['Frank Herbert'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
    ratingHalfStars: 10,
  });
  await seedBook(page, {
    title: 'Piranesi',
    authors: ['Susanna Clarke'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
  });
  await seedBook(page, {
    title: 'O Hobbit',
    authors: ['J.R.R. Tolkien'],
    language: 'pt',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lendo',
  });

  await page.goto('/recomendacoes');
  await page.getByRole('button', { name: 'Gerar Recomendações' }).first().click();
  await expect(page.getByRole('heading', { name: 'O Mar Sem Estrelas' })).toBeVisible();

  // Remove externalProvider/externalWorkId de "O Mar Sem Estrelas" na resposta do bootstrap
  // para simular uma recomendação legada resolvida via ISBN
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as {
      recommendationsCache: {
        payload: {
          forYou: Array<Record<string, unknown>>;
          becauseYouRead: Array<{ items: Array<Record<string, unknown>> }>;
        };
      } | null;
    };
    if (json.recommendationsCache) {
      for (const item of json.recommendationsCache.payload.forYou) {
        if (item.title === 'O Mar Sem Estrelas') {
          delete item.externalProvider;
          delete item.externalWorkId;
        }
      }
    }
    await route.fulfill({ response, json });
  });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'O Mar Sem Estrelas' })).toBeVisible();

  // 1. Legada resolve via endpoint de ISBN
  const isbnReq = page.waitForRequest((req) =>
    req.url().includes('/api/books/isbn/9788551005927'),
  );
  const marCard = page.locator('article[data-recommendation-card]', {
    hasText: 'O Mar Sem Estrelas',
  });
  await marCard.getByRole('button', { name: 'Lista de desejos' }).click();
  await isbnReq;

  const legacyDialog = page.getByRole('dialog');
  await expect(legacyDialog.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(legacyDialog.getByRole('radio', { name: /O Mar Sem Estrelas/ })).toBeVisible();
  await legacyDialog.getByRole('button', { name: 'Fechar painel' }).click();

  // 2. Falha 429 na Hardcover degrada imediatamente sem segunda chamada redundante ao endpoint de ISBN,
  // exibe mensagem diferenciada + "Tentar novamente" e mantém a Edição salva selecionável.
  let isbnFallbackRequested = false;
  let shouldFailCirceEditions = true;
  await page.route('**/api/books/works/hardcover/hc-work-circe/editions**', (route) => {
    if (shouldFailCirceEditions) {
      return route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Limite de consultas atingido.' }),
      });
    }
    return route.continue();
  });
  await page.route('**/api/books/isbn/9788542217001**', (route) => {
    isbnFallbackRequested = true;
    return route.continue();
  });

  const circeCard = page.locator('article[data-recommendation-card]', { hasText: 'Circe' });
  await circeCard.getByRole('button', { name: 'Lista de desejos' }).click();

  const fallbackDialog = page.getByRole('dialog');
  await expect(fallbackDialog.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(
    fallbackDialog.getByText(/Limite de consultas da Hardcover atingido temporariamente/),
  ).toBeVisible();
  await expect(
    fallbackDialog.getByText(/Exibindo a Edição já salva nesta Recomendação/),
  ).toBeVisible();
  await expect(fallbackDialog.getByRole('radio', { name: /Circe/ })).toBeVisible();
  expect(isbnFallbackRequested).toBe(false);

  // "Tentar novamente" recarrega as Edições reais quando a Hardcover volta a responder
  shouldFailCirceEditions = false;
  await fallbackDialog.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(
    fallbackDialog.getByRole('radio', { name: /Circe \(Edição Digital\)/ }),
  ).toBeVisible();

  // Atalho no rodapé abre busca em /adicionar pré-preenchida com título e Autor
  await fallbackDialog
    .getByRole('button', { name: 'Buscar esta Obra por título e Autor' })
    .click();
  await expect(page).toHaveURL(/\/adicionar\?q=Circe/i);
  await expect(page.getByRole('searchbox', { name: /Buscar por título/ })).toHaveValue(
    /Circe Madeline Miller/,
  );
});
