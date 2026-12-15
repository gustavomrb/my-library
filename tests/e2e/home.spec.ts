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

interface SeedBookPayload {
  title: string;
  authors: string[];
  isbn?: string;
  ownershipStatus?: 'no_acervo' | 'lista_de_desejos' | 'nao_possuo';
  readingStatus?: 'nao_iniciado' | 'lendo' | 'pausado' | 'lido' | 'abandonado';
  formats?: Array<'fisico' | 'ebook' | 'audiobook'>;
  totalPages?: number;
  currentPage?: number;
  progressPercent?: number;
}

async function apiCreateBook(page: Page, payload: SeedBookPayload): Promise<{ id: string }> {
  const res = await page.request.post('/api/books', { data: payload });
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { book: { id: string } };
  return body.book;
}

async function apiCreateShelf(page: Page, name: string): Promise<{ id: string }> {
  const res = await page.request.post('/api/shelves', { data: { name } });
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { shelf: { id: string } };
  return body.shelf;
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('Início: primeiro uso, saudação, estado entre leituras e atalhos', async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === 'mobile';
  await signIn(page);

  // 1. Primeiro uso (0 Livros): saudação + boas-vindas curtas + CTA para /adicionar
  await expect(page.getByRole('heading', { name: 'Olá, Clara' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Comece sua Biblioteca' })).toBeVisible();
  await expect(page.getByLabel('Buscar na Biblioteca')).toHaveCount(0);

  if (isMobile) {
    const settingsLink = page.getByRole('link', { name: 'Configurações' });
    await expect(settingsLink).toBeVisible();
    await settingsLink.click();
    await expect(page).toHaveURL(/\/configuracoes$/);
    await page.goto('/');
  } else {
    await expect(page.locator('header').getByRole('link', { name: 'Configurações' })).toBeHidden();
  }

  await page.getByRole('link', { name: 'Adicionar primeiro Livro' }).click();
  await expect(page).toHaveURL(/\/adicionar$/);

  // 2. Estado entre leituras (Livros na Biblioteca, mas 0 em Lendo)
  await apiCreateBook(page, {
    title: 'A Hora da Estrela',
    authors: ['Clarice Lispector'],
    ownershipStatus: 'no_acervo',
    readingStatus: 'nao_iniciado',
    formats: ['fisico'],
  });
  await apiCreateBook(page, {
    title: 'Quarto de Despejo',
    authors: ['Carolina Maria de Jesus'],
    ownershipStatus: 'lista_de_desejos',
    readingStatus: 'nao_iniciado',
  });
  await apiCreateShelf(page, 'Clássicos brasileiros');

  await page.goto('/');
  await expect(page.getByText('Entre leituras.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Qual será o próximo Livro?' })).toBeVisible();

  // Atalho "Não iniciados no Acervo" -> /biblioteca?secao=acervo&estado=nao_iniciado
  await page.getByRole('link', { name: 'Não iniciados no Acervo' }).click();
  await expect(page).toHaveURL(/\/biblioteca\?secao=acervo&estado=nao_iniciado$/);
  await expect(page.getByRole('heading', { name: 'A Hora da Estrela' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quarto de Despejo' })).toHaveCount(0);

  // Atalho "Lista de desejos" do convite entre leituras
  await page.goto('/');
  const betweenReadsSection = page.locator('section', {
    has: page.getByRole('heading', { name: 'Qual será o próximo Livro?' }),
  });
  await betweenReadsSection.getByRole('link', { name: 'Lista de desejos' }).click();
  await expect(page).toHaveURL(/\/biblioteca\?secao=lista_de_desejos$/);
  await expect(page.getByRole('heading', { name: 'Quarto de Despejo' })).toBeVisible();

  // Atalho "Recomendações" do convite entre leituras
  await page.goto('/');
  await betweenReadsSection.getByRole('link', { name: 'Recomendações' }).click();
  await expect(page).toHaveURL(/\/recomendacoes$/);

  // Atalhos rápidos (Acervo, Lista de desejos, Prateleiras) e faixa de adicionados recentemente
  await page.goto('/');
  const shortcuts = page.getByRole('region', { name: 'Atalhos da Biblioteca' });
  await expect(shortcuts.getByRole('link', { name: /Acervo/ })).toContainText('1');
  await expect(shortcuts.getByRole('link', { name: /Lista de desejos/ })).toContainText('1');
  await expect(shortcuts.getByRole('link', { name: /Prateleiras/ })).toContainText('1');

  await shortcuts.getByRole('link', { name: /Acervo/ }).click();
  await expect(page).toHaveURL(/\/biblioteca\?secao=acervo$/);
  await expect(page.getByRole('heading', { name: 'A Hora da Estrela' })).toBeVisible();

  await page.goto('/');
  await page
    .getByRole('region', { name: 'Atalhos da Biblioteca' })
    .getByRole('link', { name: /Lista de desejos/ })
    .click();
  await expect(page).toHaveURL(/\/biblioteca\?secao=lista_de_desejos$/);
  await expect(page.getByRole('heading', { name: 'Quarto de Despejo' })).toBeVisible();

  await page.goto('/');
  await page
    .getByRole('region', { name: 'Atalhos da Biblioteca' })
    .getByRole('link', { name: /Prateleiras/ })
    .click();
  await expect(page).toHaveURL(/\/biblioteca\?secao=prateleiras$/);
  await expect(page.getByText('Clássicos brasileiros')).toBeVisible();

  await page.goto('/');
  const recentList = page.getByRole('list', { name: 'Livros adicionados recentemente' });
  await expect(recentList).toBeVisible();
  await recentList.getByRole('link', { name: /Quarto de Despejo/ }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('link', { name: 'Voltar para Início' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para Início' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('Início: carrossel Lendo com progresso, fechamento 100%, Anotação e busca inline "na livraria"', async ({
  page,
}) => {
  await signIn(page);

  await apiCreateBook(page, {
    title: 'Dom Casmurro',
    authors: ['Machado de Assis'],
    isbn: '978-85-359-1484-9',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lendo',
    formats: ['fisico', 'ebook'],
    totalPages: 200,
    currentPage: 50,
    progressPercent: 25,
  });

  await apiCreateBook(page, {
    title: 'O Hobbit',
    authors: ['J. R. R. Tolkien'],
    ownershipStatus: 'nao_possuo',
    readingStatus: 'lendo',
    formats: ['audiobook'],
    progressPercent: 40,
  });

  await apiCreateBook(page, {
    title: 'Memórias Póstumas de Brás Cubas',
    authors: ['Machado de Assis'],
    ownershipStatus: 'lista_de_desejos',
    readingStatus: 'nao_iniciado',
    formats: ['fisico'],
  });

  await page.goto('/');
  await expect(page.getByText('Você está lendo 2 Livros agora.')).toBeVisible();

  const readingList = page.getByRole('list', { name: 'Livros em Lendo' });
  await expect(readingList).toBeVisible();

  const domCard = readingList.getByRole('listitem', { name: 'Lendo: Dom Casmurro' });
  await expect(domCard.getByLabel('Progresso de leitura: 25%')).toBeVisible();
  await expect(domCard).toContainText('Página 50 de 200');
  await expect(domCard).toContainText('Sem Anotações ainda');

  // 1. Atualizar progresso diretamente do Início sem sair de /
  await domCard.getByRole('button', { name: 'Atualizar progresso' }).click();
  const progressDialog = page.getByRole('dialog', { name: 'Atualizar Progresso de leitura' });
  await expect(progressDialog).toBeVisible();
  await progressDialog.getByLabel('Página atual').fill('120');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();

  await expect(progressDialog).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await expect(domCard.getByLabel('Progresso de leitura: 60%')).toBeVisible();
  await expect(domCard).toContainText('Página 120 de 200');

  // 2. Criar Anotação diretamente do Início com referência pré-preenchida (p. 120)
  await domCard.getByRole('button', { name: 'Anotar' }).click();
  const noteDialog = page.getByRole('dialog', { name: 'Nova Anotação' });
  await expect(noteDialog).toBeVisible();
  await expect(noteDialog.locator('#note-progress-ref-input')).toHaveValue('120');
  await noteDialog.getByRole('button', { name: 'Citação' }).click();
  await noteDialog.getByLabel('Texto da Anotação').fill('Olhos de ressaca.');
  await noteDialog.getByRole('button', { name: 'Salvar Anotação' }).click();

  await expect(noteDialog).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await expect(domCard).toContainText('1 Anotação');

  // Persiste após reload e aparece na Ficha do Livro
  await page.reload();
  await expect(
    page
      .getByRole('list', { name: 'Livros em Lendo' })
      .getByRole('listitem', { name: 'Lendo: Dom Casmurro' }),
  ).toContainText('Página 120 de 200');
  await expect(
    page
      .getByRole('list', { name: 'Livros em Lendo' })
      .getByRole('listitem', { name: 'Lendo: Dom Casmurro' }),
  ).toContainText('1 Anotação');

  // 3. Atingir 100% no carrossel -> atalho "Marcar como Lido" -> painel de fechamento
  const hobbitCard = page
    .getByRole('list', { name: 'Livros em Lendo' })
    .getByRole('listitem', { name: 'Lendo: O Hobbit' });
  await hobbitCard.getByRole('button', { name: 'Atualizar progresso' }).click();
  const hobbitProgressDialog = page.getByRole('dialog', {
    name: 'Atualizar Progresso de leitura',
  });
  await hobbitProgressDialog.getByLabel('Percentual concluído (%)').fill('100');
  await expect(hobbitProgressDialog).toContainText('Chegou a 100%!');
  await hobbitProgressDialog.getByRole('button', { name: 'Marcar como Lido' }).click();

  const closureDialog = page.getByRole('dialog', { name: 'Leitura concluída' });
  await expect(closureDialog).toBeVisible();
  await closureDialog.getByRole('button', { name: 'Agora não' }).click();
  await expect(closureDialog).toBeHidden();
  await expect(page.getByText('Você está lendo 1 Livro agora.')).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Livros em Lendo' }).getByRole('listitem'),
  ).toHaveCount(1);

  // 4. Busca rápida inline ("na livraria"): Autor sem acento, ISBN sem hífen, Situação de posse + Formatos
  const searchInput = page.getByLabel('Buscar na Biblioteca');
  await searchInput.fill('machado');

  const inlineResults = page.getByRole('region', { name: 'Resultados da busca rápida' });
  await expect(inlineResults).toContainText('Na sua Biblioteca (2)');

  const domResult = inlineResults.getByRole('link', { name: /Dom Casmurro/ });
  await expect(domResult.locator('[data-ownership-badge="no_acervo"]')).toContainText('No acervo');
  await expect(domResult.locator('[data-format-icon="fisico"]')).toHaveAttribute(
    'aria-label',
    'Físico',
  );
  await expect(domResult.locator('[data-format-icon="ebook"]')).toHaveAttribute(
    'aria-label',
    'E-book',
  );
  await expect(domResult.locator('[data-format-icon="fisico"]')).toHaveText('');

  const memoriasResult = inlineResults.getByRole('link', {
    name: /Memórias Póstumas de Brás Cubas/,
  });
  await expect(memoriasResult.locator('[data-ownership-badge="lista_de_desejos"]')).toContainText(
    'Lista de desejos',
  );

  // Busca por ISBN sem hífens
  await searchInput.fill('9788535914849');
  await expect(inlineResults).toContainText('Na sua Biblioteca (1)');
  await expect(inlineResults.getByRole('link', { name: /Dom Casmurro/ })).toBeVisible();

  // Busca por Livro "Não possuo" com Audiobook
  await searchInput.fill('hobbit');
  const hobbitResult = inlineResults.getByRole('link', { name: /O Hobbit/ });
  await expect(hobbitResult.locator('[data-ownership-badge="nao_possuo"]')).toContainText(
    'Não possuo',
  );
  await expect(hobbitResult.locator('[data-format-icon="audiobook"]')).toHaveAttribute(
    'aria-label',
    'Audiobook',
  );

  // Abrir Ficha do Livro a partir da busca inline e voltar para Início
  await domResult.or(hobbitResult).first().click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('link', { name: 'Voltar para Início' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para Início' }).click();
  await expect(page).toHaveURL(/\/$/);

  // Busca sem resultados oferece atalho direto para /adicionar?q=...
  await page.getByLabel('Buscar na Biblioteca').fill('Duna');
  await expect(inlineResults).toContainText('Nenhum Livro encontrado com “Duna”.');
  await inlineResults.getByRole('link', { name: 'Adicionar “Duna” à Biblioteca' }).click();
  await expect(page).toHaveURL(/\/adicionar\?q=Duna$/);
});
