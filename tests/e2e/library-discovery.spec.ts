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
  genres?: string[];
  totalPages?: number;
  currentPage?: number;
  progressPercent?: number;
  finishedAt?: string;
  ratingHalfStars?: number;
  impressionText?: string;
  isFavorite?: boolean;
  externalRating?: number;
  externalRatingsCount?: number;
  externalRatingSource?: 'hardcover' | 'google_books' | 'brasilapi' | 'open_library';
  shelfIds?: string[];
}

async function apiCreateShelf(page: Page, name: string): Promise<{ id: string; name: string }> {
  const res = await page.request.post('/api/shelves', {
    data: { name },
  });
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { shelf: { id: string; name: string } };
  return body.shelf;
}

async function apiCreateBook(page: Page, payload: SeedBookPayload): Promise<{ id: string }> {
  const res = await page.request.post('/api/books', {
    data: payload,
  });
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as { book: { id: string } };
  return body.book;
}

async function getVisibleBookTitles(page: Page, listName = 'Livros da Biblioteca'): Promise<string[]> {
  const list = page.getByRole('list', { name: listName });
  await expect(list).toBeVisible();
  return list.locator('li h2').allTextContents();
}

async function toggleFilterOption(
  page: Page,
  isMobile: boolean,
  dimensionLabel: string,
  optionLabel: string,
) {
  if (isMobile) {
    const dialog = page.getByRole('dialog', { name: 'Filtros da Biblioteca' });
    if (!(await dialog.isVisible())) {
      await page.getByRole('button', { name: 'Filtros' }).click();
      await expect(dialog).toBeVisible();
    }
    const group = dialog.getByRole('group', { name: `Filtrar por ${dimensionLabel}` });
    await group.getByRole('button', { name: optionLabel, exact: true }).click();
  } else {
    const bar = page.getByRole('region', { name: 'Barra de filtros' });
    if (!(await bar.isVisible())) {
      await page.getByRole('button', { name: /^Filtros/ }).click();
      await expect(bar).toBeVisible();
    }
    const trigger = bar.getByRole('button', { name: new RegExp(`^${dimensionLabel}`) });
    const group = bar.getByRole('group', { name: `Filtrar por ${dimensionLabel}` });
    if (!(await group.isVisible())) {
      await trigger.click();
      await expect(group).toBeVisible();
    }
    await group.getByRole('button', { name: optionLabel, exact: true }).click();
  }
}

async function closeFiltersOverlayIfMobile(page: Page, isMobile: boolean) {
  if (isMobile) {
    const dialog = page.getByRole('dialog', { name: 'Filtros da Biblioteca' });
    if (await dialog.isVisible()) {
      await dialog.getByRole('button', { name: /^Ver \d+ Livro/ }).click();
      await expect(dialog).toBeHidden();
    }
  } else {
    await page.keyboard.press('Escape');
  }
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('Busca sem acento/ISBN, 7 filtros combinados OU/E, 5 ordenações, selos better posters, Lista compacta, estado vazio e Prateleira', async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === 'mobile';
  await signIn(page);

  // Cria 2 Prateleiras
  const shelfBrasileiros = await apiCreateShelf(page, 'Brasileiros');
  const shelfFiccao = await apiCreateShelf(page, 'Ficção Especulativa');

  // Cria 5 Livros distintos com características variadas (ordem de criação proposital para testar ordenações)
  await apiCreateBook(page, {
    title: 'Coração de Vidro',
    authors: ['Zélia Gattai', 'Outro Autor'],
    isbn: '978-85-359-0277-5',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
    formats: ['fisico', 'ebook'],
    genres: ['Biografia e Memórias'],
    finishedAt: '2026-01-10',
    ratingHalfStars: 9, // 4,5★
    isFavorite: true,
    externalRating: 4.1, // não deve aparecer na capa porque há avaliação da leitora
    shelfIds: [shelfBrasileiros.id],
  });

  await apiCreateBook(page, {
    title: 'Duna',
    authors: ['Frank Herbert'],
    isbn: '9788576573135',
    ownershipStatus: 'no_acervo',
    readingStatus: 'lendo',
    formats: ['audiobook'],
    genres: ['Ficção científica'],
    totalPages: 680,
    currentPage: 340,
    progressPercent: 50,
    isFavorite: true,
    externalRating: 4.7, // não deve aparecer na capa porque está em Lendo
    shelfIds: [shelfFiccao.id],
  });

  await apiCreateBook(page, {
    title: 'A Hora da Estrela',
    authors: ['Clarice Lispector'],
    isbn: '9788532508126',
    ownershipStatus: 'lista_de_desejos',
    readingStatus: 'nao_iniciado',
    formats: ['ebook'],
    genres: ['Ficção literária'],
    externalRating: 4.6, // DEVE aparecer como média externa discreta (sem avaliação e fora de Lendo)
    externalRatingsCount: 1234,
    externalRatingSource: 'hardcover',
    shelfIds: [shelfBrasileiros.id],
  });

  await apiCreateBook(page, {
    title: 'O Hobbit',
    authors: ['J. R. R. Tolkien'],
    isbn: '9788595084742',
    ownershipStatus: 'nao_possuo',
    readingStatus: 'lido',
    formats: ['fisico'],
    genres: ['Fantasia'],
    finishedAt: '2026-03-20',
    ratingHalfStars: 6, // 3,0★
    isFavorite: false,
    shelfIds: [shelfFiccao.id],
  });

  await apiCreateBook(page, {
    title: 'Memórias Póstumas',
    authors: ['Machado de Assis'],
    isbn: '9788525406958',
    ownershipStatus: 'no_acervo',
    readingStatus: 'pausado',
    formats: ['fisico', 'audiobook'],
    genres: ['Clássico'],
    impressionText: 'Leitura rica em ironia.',
    externalRating: 4.8, // não deve aparecer na capa porque há Avaliação textual da leitora
    isFavorite: false,
    shelfIds: [shelfBrasileiros.id, shelfFiccao.id],
  });

  await page.goto('/biblioteca');
  const libraryList = page.getByRole('list', { name: 'Livros da Biblioteca' });
  await expect(libraryList).toBeVisible();

  // 1. Selos better posters na Grade
  await expect(libraryList).toHaveAttribute('data-view-mode', 'grade');

  const coracaoItem = libraryList.locator('li', { hasText: 'Coração de Vidro' });
  await expect(coracaoItem.locator('[data-badge="favorite"]')).toBeVisible();
  await expect(coracaoItem.locator('[data-badge="user-rating"]')).toContainText('4,5');
  await expect(coracaoItem.locator('[data-badge="external-rating"]')).toHaveCount(0);

  const dunaItem = libraryList.locator('li', { hasText: 'Duna' });
  await expect(dunaItem.locator('[data-badge="favorite"]')).toBeVisible();
  await expect(dunaItem.locator('[data-badge="reading-progress"]')).toHaveAttribute(
    'aria-valuenow',
    '50',
  );
  await expect(dunaItem.locator('[data-badge="external-rating"]')).toHaveCount(0);

  const horaItem = libraryList.locator('li', { hasText: 'A Hora da Estrela' });
  const horaGridBadge = horaItem.locator('[data-badge="external-rating"]');
  await expect(horaGridBadge).toHaveText('4,6');
  await expect(horaGridBadge).toHaveAttribute('title', /Hardcover/);
  await expect(horaGridBadge).toHaveAttribute('aria-label', /Média externa 4,6 · Hardcover/);
  await expect(horaItem.locator('[data-badge="user-rating"]')).toHaveCount(0);
  await expect(horaItem.locator('[data-badge="reading-progress"]')).toHaveCount(0);

  // Livro com Avaliação textual (sem estrelas) e externalRating não exibe média externa
  const memoriasItem = libraryList.locator('li', { hasText: 'Memórias Póstumas' });
  await expect(memoriasItem.locator('[data-badge="external-rating"]')).toHaveCount(0);

  // 2. Alternância para Lista compacta: ícone semântico de Situação de posse + ícones puros de Formatos
  await page.getByRole('button', { name: 'Lista compacta' }).click();
  await expect(libraryList).toHaveAttribute('data-view-mode', 'lista');

  const coracaoRow = libraryList.locator('li', { hasText: 'Coração de Vidro' });
  await expect(coracaoRow.locator('[data-ownership-icon="no_acervo"]')).toBeVisible();
  await expect(coracaoRow.locator('[data-format-icon="fisico"]')).toBeVisible();
  await expect(coracaoRow.locator('[data-format-icon="ebook"]')).toBeVisible();

  const horaRow = libraryList.locator('li', { hasText: 'A Hora da Estrela' });
  const horaListBadge = horaRow.locator('[data-badge="external-rating"]');
  await expect(horaListBadge).toHaveText('4,6');
  await expect(horaListBadge).toHaveAttribute('title', /Hardcover/);
  await expect(horaListBadge).toHaveAttribute('aria-label', /Média externa 4,6 · Hardcover/);
  await expect(horaRow.locator('[data-ownership-icon="lista_de_desejos"]')).toBeVisible();
  await expect(horaRow.locator('[data-format-icon="ebook"]')).toBeVisible();

  const hobbitRow = libraryList.locator('li', { hasText: 'O Hobbit' });
  await expect(hobbitRow.locator('[data-ownership-icon="nao_possuo"]')).toBeVisible();
  await expect(hobbitRow.locator('[data-format-icon="fisico"]')).toBeVisible();

  // Volta para Grade
  await page.getByRole('button', { name: 'Grade' }).click();
  await expect(libraryList).toHaveAttribute('data-view-mode', 'grade');

  // 3. Busca instantânea sem acento/maiúsculas por título, Autor e ISBN
  const searchInput = page.getByLabel('Buscar na Biblioteca');

  // Título sem acento e caixa diferente
  await searchInput.fill('coracao de vidro');
  await expect(libraryList.locator('li')).toHaveCount(1);
  await expect(libraryList).toContainText('Coração de Vidro');

  // Autor sem acento
  await searchInput.fill('zelia gattai');
  await expect(libraryList.locator('li')).toHaveCount(1);
  await expect(libraryList).toContainText('Coração de Vidro');

  // ISBN sem hífens encontra livro salvo com hífens
  await searchInput.fill('9788535902775');
  await expect(libraryList.locator('li')).toHaveCount(1);
  await expect(libraryList).toContainText('Coração de Vidro');

  // Limpa busca
  await page.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(libraryList.locator('li')).toHaveCount(5);

  // 4. Botão rápido de Favoritos (1 toque)
  const quickFavBtn = page.getByRole('button', { name: 'Favoritos', exact: true });
  await quickFavBtn.click();
  await expect(quickFavBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(libraryList.locator('li')).toHaveCount(2);
  await expect(libraryList).toContainText('Coração de Vidro');
  await expect(libraryList).toContainText('Duna');
  await quickFavBtn.click();
  await expect(libraryList.locator('li')).toHaveCount(5);

  // 5. 7 dimensões de filtro: OU intra-dimensão e E inter-dimensão
  // Estado de leitura: Lido OU Pausado => Coração de Vidro, O Hobbit, Memórias Póstumas (3)
  await toggleFilterOption(page, isMobile, 'Estado de leitura', 'Lido');
  await toggleFilterOption(page, isMobile, 'Estado de leitura', 'Pausado');
  await closeFiltersOverlayIfMobile(page, isMobile);
  await expect(libraryList.locator('li')).toHaveCount(3);

  // Combina com E inter-dimensão -> Situação de posse: No acervo => Coração de Vidro, Memórias Póstumas (2)
  await toggleFilterOption(page, isMobile, 'Situação de posse', 'No acervo');
  await closeFiltersOverlayIfMobile(page, isMobile);
  await expect(libraryList.locator('li')).toHaveCount(2);

  // Combina com Avaliação: 4★ ou mais => apenas Coração de Vidro (1)
  await toggleFilterOption(page, isMobile, 'Avaliação', '4★ ou mais');
  await closeFiltersOverlayIfMobile(page, isMobile);
  await expect(libraryList.locator('li')).toHaveCount(1);
  await expect(libraryList).toContainText('Coração de Vidro');

  // Limpa filtros
  if (isMobile) {
    await page.getByRole('button', { name: 'Filtros' }).click();
    const dialog = page.getByRole('dialog', { name: 'Filtros da Biblioteca' });
    await dialog.getByRole('button', { name: 'Limpar filtros' }).click();
    await closeFiltersOverlayIfMobile(page, true);
  } else {
    await page
      .getByRole('region', { name: 'Barra de filtros' })
      .getByRole('button', { name: 'Limpar filtros' })
      .click();
  }
  await expect(libraryList.locator('li')).toHaveCount(5);

  // Testa Avaliação: Com avaliação (3: Coração, O Hobbit, Memórias) vs Sem avaliação (2: Duna, A Hora da Estrela)
  await toggleFilterOption(page, isMobile, 'Avaliação', 'Com avaliação');
  await closeFiltersOverlayIfMobile(page, isMobile);
  await expect(libraryList.locator('li')).toHaveCount(3);
  await toggleFilterOption(page, isMobile, 'Avaliação', 'Com avaliação');
  await toggleFilterOption(page, isMobile, 'Avaliação', 'Sem avaliação');
  await closeFiltersOverlayIfMobile(page, isMobile);
  await expect(libraryList.locator('li')).toHaveCount(2);
  await toggleFilterOption(page, isMobile, 'Avaliação', 'Sem avaliação');
  await closeFiltersOverlayIfMobile(page, isMobile);
  await expect(libraryList.locator('li')).toHaveCount(5);

  // Testa Formato + Prateleira + Gênero
  await toggleFilterOption(page, isMobile, 'Formato', 'Audiobook');
  await toggleFilterOption(page, isMobile, 'Prateleira', 'Ficção Especulativa');
  await closeFiltersOverlayIfMobile(page, isMobile);
  // Duna (audiobook + Ficção Especulativa) e Memórias Póstumas (audiobook + Ficção Especulativa)
  await expect(libraryList.locator('li')).toHaveCount(2);

  // Filtra também por Gênero: Ficção científica => apenas Duna
  await toggleFilterOption(page, isMobile, 'Gênero', 'Ficção científica');
  await closeFiltersOverlayIfMobile(page, isMobile);
  await expect(libraryList.locator('li')).toHaveCount(1);
  await expect(libraryList).toContainText('Duna');

  // Limpa filtros e verifica "Situação de posse" ausente em Acervo
  if (isMobile) {
    await page.getByRole('button', { name: 'Filtros' }).click();
    const dialog = page.getByRole('dialog', { name: 'Filtros da Biblioteca' });
    await dialog.getByRole('button', { name: 'Limpar filtros' }).click();
    await closeFiltersOverlayIfMobile(page, true);
  } else {
    await page
      .getByRole('region', { name: 'Barra de filtros' })
      .getByRole('button', { name: 'Limpar filtros' })
      .click();
  }

  await page.getByRole('tab', { name: /Acervo/ }).click();
  if (isMobile) {
    await page.getByRole('button', { name: 'Filtros' }).click();
    const dialog = page.getByRole('dialog', { name: 'Filtros da Biblioteca' });
    await expect(dialog.getByRole('group', { name: 'Filtrar por Situação de posse' })).toHaveCount(0);
    await closeFiltersOverlayIfMobile(page, true);
  } else {
    const bar = page.getByRole('region', { name: 'Barra de filtros' });
    await expect(bar.getByRole('button', { name: /^Situação de posse/ })).toHaveCount(0);
  }

  // 6. Estado vazio em recorte específico com os 3 atalhos
  // "A Hora da Estrela" está em Lista de desejos, não no Acervo
  await searchInput.fill('A Hora da Estrela');
  const emptySection = page.getByRole('region', { name: 'Nenhum Livro encontrado' });
  await expect(emptySection).toBeVisible();
  await expect(emptySection.getByRole('button', { name: 'Limpar filtros' })).toBeVisible();
  await expect(
    emptySection.getByRole('button', { name: 'Buscar em toda a Biblioteca' }),
  ).toBeVisible();
  await expect(
    emptySection.getByRole('link', { name: "Adicionar 'A Hora da Estrela' à Biblioteca" }),
  ).toBeVisible();

  // Clicar em "Buscar em toda a Biblioteca" muda para Todos e encontra o Livro!
  await emptySection.getByRole('button', { name: 'Buscar em toda a Biblioteca' }).click();
  await expect(page.getByRole('tab', { name: /Todos/ })).toHaveAttribute('aria-selected', 'true');
  await expect(libraryList.locator('li')).toHaveCount(1);
  await expect(libraryList).toContainText('A Hora da Estrela');

  // Busca por termo inexistente e testa atalho "Adicionar '[termo]' à Biblioteca"
  await searchInput.fill('Livro Inexistente XYZ');
  await expect(emptySection).toBeVisible();
  await expect(
    emptySection.getByRole('button', { name: 'Buscar em toda a Biblioteca' }),
  ).toHaveCount(0);
  await emptySection.getByRole('link', { name: "Adicionar 'Livro Inexistente XYZ' à Biblioteca" }).click();
  await expect(page).toHaveURL(/\/adicionar\?q=Livro%20Inexistente%20XYZ/);
  await expect(page.getByLabel('Buscar por título, Autor ou ISBN')).toHaveValue(
    'Livro Inexistente XYZ',
  );

  // Volta para Biblioteca para testar as 5 ordenações
  await page.goto('/biblioteca');
  await expect(libraryList.locator('li')).toHaveCount(5);

  const sortSelect = page.getByLabel('Ordenar Livros');

  // Adicionados recentemente (padrão): último criado primeiro
  await expect(sortSelect).toHaveValue('recent_added');
  const recentAddedTitles = await getVisibleBookTitles(page);
  expect(recentAddedTitles[0]).toBe('Memórias Póstumas');

  // Lidos recentemente: O Hobbit (2026-03-20) antes de Coração de Vidro (2026-01-10)
  await sortSelect.selectOption('recent_read');
  const recentReadTitles = await getVisibleBookTitles(page);
  expect(recentReadTitles.slice(0, 2)).toEqual(['O Hobbit', 'Coração de Vidro']);

  // Melhor avaliados: Coração de Vidro (4,5★) antes de O Hobbit (3,0★)
  await sortSelect.selectOption('highest_rated');
  const highestRatedTitles = await getVisibleBookTitles(page);
  expect(highestRatedTitles.slice(0, 2)).toEqual(['Coração de Vidro', 'O Hobbit']);

  // Título (A–Z)
  await sortSelect.selectOption('title_asc');
  expect(await getVisibleBookTitles(page)).toEqual([
    'A Hora da Estrela',
    'Coração de Vidro',
    'Duna',
    'Memórias Póstumas',
    'O Hobbit',
  ]);

  // Autor (A–Z) pelo primeiro Autor: Clarice, Frank, J. R. R., Machado, Zélia
  await sortSelect.selectOption('author_asc');
  expect(await getVisibleBookTitles(page)).toEqual([
    'A Hora da Estrela',
    'Duna',
    'O Hobbit',
    'Memórias Póstumas',
    'Coração de Vidro',
  ]);

  // 7. Dentro de /biblioteca/prateleiras/:id: busca rápida, 5 ordenações e alternador Grade/Lista
  await page.goto(`/biblioteca/prateleiras/${shelfBrasileiros.id}`);
  const shelfList = page.getByRole('list', { name: 'Livros da Prateleira' });
  await expect(shelfList.locator('li')).toHaveCount(3);

  const shelfSort = page.getByLabel('Ordenar Livros');
  await expect(shelfSort).toHaveValue('recent_added');
  expect((await getVisibleBookTitles(page, 'Livros da Prateleira'))[0]).toBe('Memórias Póstumas');

  await shelfSort.selectOption('recent_read');
  expect((await getVisibleBookTitles(page, 'Livros da Prateleira'))[0]).toBe('Coração de Vidro');

  await shelfSort.selectOption('highest_rated');
  expect((await getVisibleBookTitles(page, 'Livros da Prateleira'))[0]).toBe('Coração de Vidro');

  await shelfSort.selectOption('title_asc');
  expect(await getVisibleBookTitles(page, 'Livros da Prateleira')).toEqual([
    'A Hora da Estrela',
    'Coração de Vidro',
    'Memórias Póstumas',
  ]);

  await shelfSort.selectOption('author_asc');
  expect(await getVisibleBookTitles(page, 'Livros da Prateleira')).toEqual([
    'A Hora da Estrela',
    'Memórias Póstumas',
    'Coração de Vidro',
  ]);

  await page.getByRole('button', { name: 'Lista compacta' }).click();
  await expect(shelfList).toHaveAttribute('data-view-mode', 'lista');

  await page.getByLabel('Buscar nesta Prateleira').fill('memorias');
  await expect(shelfList.locator('li')).toHaveCount(1);
  await expect(shelfList).toContainText('Memórias Póstumas');
});

test('Preserva recorte, busca, filtros, ordenação, modo Lista compacta e posição de rolagem ao abrir Ficha do Livro e voltar', async ({
  page,
}) => {
  await signIn(page);

  // Cria 24 Livros no Acervo para garantir rolagem vertical expressiva em mobile e desktop
  for (let i = 1; i <= 24; i += 1) {
    const padded = String(i).padStart(2, '0');
    await apiCreateBook(page, {
      title: `Crônica Volume ${padded}`,
      authors: [`Autora ${padded}`],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lido',
      formats: ['fisico'],
      isFavorite: true,
      ratingHalfStars: 8,
    });
  }

  await page.goto('/biblioteca');
  await page.getByRole('tab', { name: /Acervo/ }).click();
  await page.getByLabel('Buscar na Biblioteca').fill('cronica');
  await page.getByRole('button', { name: 'Favoritos', exact: true }).click();
  await page.getByLabel('Ordenar Livros').selectOption('title_asc');
  await page.getByRole('button', { name: 'Lista compacta' }).click();

  const libraryList = page.getByRole('list', { name: 'Livros da Biblioteca' });
  await expect(libraryList).toHaveAttribute('data-view-mode', 'lista');
  await expect(libraryList.locator('li')).toHaveCount(24);

  // Rola até perto do final da lista e abre o volume 20
  const targetLink = libraryList.getByRole('link', { name: /Crônica Volume 20/ });
  await targetLink.scrollIntoViewIfNeeded();
  const scrollBeforeOpen = await page.evaluate(() => window.scrollY);
  expect(scrollBeforeOpen).toBeGreaterThan(200);

  await targetLink.click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Crônica Volume 20' })).toBeVisible();

  // Volta clicando em "Voltar para Biblioteca"
  await page.getByRole('link', { name: 'Voltar para Biblioteca' }).click();
  await expect(page).toHaveURL(/\/biblioteca/);

  // Verifica preservação integral de recorte, busca, Favoritos, ordenação e Lista compacta
  await expect(page.getByRole('tab', { name: /Acervo/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Buscar na Biblioteca')).toHaveValue('cronica');
  await expect(page.getByRole('button', { name: 'Favoritos', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Ordenar Livros')).toHaveValue('title_asc');
  await expect(page.getByRole('list', { name: 'Livros da Biblioteca' })).toHaveAttribute(
    'data-view-mode',
    'lista',
  );

  // Verifica preservação da posição de rolagem
  await expect
    .poll(async () => page.evaluate(() => window.scrollY), { timeout: 5000 })
    .toBeGreaterThan(150);
});

test('Exibe painel global de Páginas lidas na Biblioteca, lista excluídos e não muda com aba ou busca', async ({
  page,
}) => {
  await signIn(page);

  await apiCreateBook(page, {
    title: 'Duna',
    authors: ['Frank Herbert'],
    ownershipStatus: 'no_acervo',
    readingStatus: 'lido',
    totalPages: 400,
    currentPage: 400,
    progressPercent: 100,
  });

  await apiCreateBook(page, {
    title: 'Emprestado em Leitura',
    authors: ['Autora Teste'],
    ownershipStatus: 'nao_possuo',
    readingStatus: 'lendo',
    totalPages: 300,
    currentPage: 100,
    progressPercent: 33,
  });

  await apiCreateBook(page, {
    title: 'Na Fila do Acervo',
    authors: ['Autora Fila'],
    ownershipStatus: 'no_acervo',
    readingStatus: 'nao_iniciado',
    totalPages: 500,
  });

  await apiCreateBook(page, {
    title: 'Livro Sem Páginas',
    authors: ['Autora Sem Páginas'],
    ownershipStatus: 'no_acervo',
    readingStatus: 'nao_iniciado',
  });

  await apiCreateBook(page, {
    title: 'Desejo Fora do Escopo',
    authors: ['Autora Desejo'],
    ownershipStatus: 'lista_de_desejos',
    readingStatus: 'nao_iniciado',
    totalPages: 600,
  });

  await page.goto('/biblioteca');

  const panel = page.getByRole('region', { name: 'Páginas lidas' });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('500 de 1.200');
  await panel.getByRole('button', { name: 'Detalhes' }).click();
  await expect(panel).toContainText('Lidas: 500');
  await expect(panel).toContainText('Falta nas leituras em andamento: 200');
  await expect(panel).toContainText('Ainda não lidas: 500');

  // Aviso expansível com link para o Livro sem número de páginas
  const excludedToggle = panel.getByRole('button', {
    name: /1 Livro ficou de fora \(sem nº de páginas\)/,
  });
  await expect(excludedToggle).toBeVisible();
  await excludedToggle.click();
  await expect(panel.getByRole('link', { name: 'Livro Sem Páginas' })).toBeVisible();

  // Trocar de aba, aplicar filtro ou buscar não altera os números globais
  await page.getByRole('tab', { name: /Lista de desejos/ }).click();
  await expect(panel).toContainText('500 de 1.200');
  await page.getByRole('button', { name: 'Favoritos', exact: true }).click();
  await expect(panel).toContainText('500 de 1.200');
  await page.getByLabel('Buscar na Biblioteca').fill('Desejo');
  await expect(panel).toContainText('500 de 1.200');
});
