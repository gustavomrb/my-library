import { expect, test, type Page } from '@playwright/test';

const API_ORIGIN = 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha').fill(INITIAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: /Olá,/ })).toBeVisible();
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('acessibilidade: skip-to-content, dialog portal z-[60] com focus trap/restoration/Escape, focus rings e ARIA roles', async ({
  page,
}) => {
  await login(page);

  // 1. Skip-to-content link: primeiro foco por teclado leva ao <main id="conteudo-principal">
  const skipLink = page.getByRole('link', { name: 'Pular para o conteúdo principal' });
  await skipLink.focus();
  await expect(skipLink).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#conteudo-principal')).toBeFocused();

  // 2. Cria um livro em leitura com capa tipográfica para validar ProgressRing, BookCover e Dialog
  const createRes = await page.request.post('/api/books', {
    data: {
      title: 'O Sol é Para Todos',
      authors: ['Harper Lee'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 300,
      currentPage: 75,
    },
  });
  expect(createRes.ok()).toBe(true);
  const { book } = (await createRes.json()) as { book: { id: string } };

  // 3. BookCover tipográfica expõe role="img" com aria-label acessível
  await page.goto(`/livros/${book.id}`);
  const typographicCover = page.getByRole('img', {
    name: 'Capa tipográfica de O Sol é Para Todos',
  });
  await expect(typographicCover).toBeVisible();

  // 4. ProgressRing expõe role="progressbar" com aria-valuenow/min/max
  await page.goto('/');
  const progressBar = page.getByRole('progressbar', { name: 'Progresso de leitura: 25%' });
  await expect(progressBar).toBeVisible();
  await expect(progressBar).toHaveAttribute('aria-valuenow', '25');
  await expect(progressBar).toHaveAttribute('aria-valuemin', '0');
  await expect(progressBar).toHaveAttribute('aria-valuemax', '100');

  // 5. Dialog portal (z-[60]), focus trap, Escape e restauração de foco
  const triggerButton = page.getByRole('button', { name: 'Atualizar progresso' });
  await triggerButton.focus();
  await triggerButton.click();

  const dialog = page.getByRole('dialog', { name: 'Atualizar Progresso de leitura' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');

  // Verifica portal direto no document.body com z-index 60
  const portalInfo = await dialog.evaluate((el) => {
    const backdrop = el.parentElement;
    return {
      isDirectBodyChild: backdrop?.parentElement === document.body,
      zIndex: backdrop ? getComputedStyle(backdrop).zIndex : null,
      focusInsideDialog: el.contains(document.activeElement),
    };
  });
  expect(portalInfo.isDirectBodyChild).toBe(true);
  expect(portalInfo.zIndex).toBe('60');
  expect(portalInfo.focusInsideDialog).toBe(true);

  // Verifica focus trap com Tab e Shift+Tab (nunca escapa do dialog)
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const stillInside = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(stillInside).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  const stillInsideShiftTab = await dialog.evaluate((el) => el.contains(document.activeElement));
  expect(stillInsideShiftTab).toBe(true);

  // Verifica focus ring visível no input .soft-input dentro do modal
  const pageInput = dialog.getByLabel('Página atual');
  await pageInput.focus();
  const inputFocusBoxShadow = await pageInput.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(inputFocusBoxShadow).not.toBe('none');

  // Verifica fechamento por Escape e restauração de foco no botão que abriu o modal
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(triggerButton).toBeFocused();

  // 6. Verifica focus ring no <select> de ordenação em /biblioteca
  await page.goto('/biblioteca');
  const sortSelect = page.getByLabel('Ordenar Livros');
  await sortSelect.focus();
  const selectFocusBoxShadow = await sortSelect.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(selectFocusBoxShadow).not.toBe('none');
});

test('mobile: StarRatingInput >=24x44 sem sobreposição, dock z-30 abaixo de menus z-40 e alvos de toque >=44px', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Validação exclusiva do viewport mobile');

  await login(page);

  const createRes = await page.request.post('/api/books', {
    data: {
      title: 'Memórias Póstumas de Brás Cubas',
      authors: ['Machado de Assis'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 240,
      currentPage: 80,
      ratingHalfStars: 8,
    },
  });
  expect(createRes.ok()).toBe(true);
  const { book } = (await createRes.json()) as { book: { id: string } };

  // 1. Dock flutuante e alvos da Biblioteca (>=44px)
  await page.goto('/biblioteca');
  const dockLinks = page.locator('nav[aria-label="Navegação inferior"] a');
  const dockCount = await dockLinks.count();
  for (let i = 0; i < dockCount; i++) {
    const box = await dockLinks.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  for (const label of ['Favoritos', 'Filtros', 'Grade', 'Lista compacta']) {
    const box = await page.getByRole('button', { name: label }).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  // 2. Ficha do Livro: dock z-30 < menu z-40 e clearing do <main> >= 120px
  await page.goto(`/livros/${book.id}`);
  const moreOptions = page.getByRole('button', { name: 'Mais opções' });
  const moreBox = await moreOptions.boundingBox();
  expect(moreBox).not.toBeNull();
  expect(moreBox!.width).toBeGreaterThanOrEqual(44);
  expect(moreBox!.height).toBeGreaterThanOrEqual(44);

  await moreOptions.click();
  const layers = await page.evaluate(() => {
    const dock = document.querySelector('nav[aria-label="Navegação inferior"]')?.parentElement;
    const menu = document.querySelector('[role="menu"]');
    const main = document.querySelector('main');
    return {
      dockZ: dock ? Number(getComputedStyle(dock).zIndex) : 0,
      menuZ: menu ? Number(getComputedStyle(menu).zIndex) : 0,
      mainPb: main ? parseFloat(getComputedStyle(main).paddingBottom) : 0,
    };
  });
  expect(layers.dockZ).toBe(30);
  expect(layers.menuZ).toBe(40);
  expect(layers.menuZ).toBeGreaterThan(layers.dockZ);
  expect(layers.mainPb).toBeGreaterThanOrEqual(120);
  await page.keyboard.press('Escape');

  // 3. StarRatingInput: 10 meias estrelas >=24x44 sem sobreposição
  const starAudit = await page.evaluate(() => {
    const buttons = Array.from(
      document.querySelectorAll('[aria-label="Pontuação em estrelas"] button'),
    );
    const rects = buttons.map((b) => b.getBoundingClientRect());
    let overlaps = 0;
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (ox > 0.1 && oy > 0.1) overlaps++;
      }
    }
    return {
      count: rects.length,
      minW: Math.min(...rects.map((r) => r.width)),
      minH: Math.min(...rects.map((r) => r.height)),
      overlaps,
    };
  });
  expect(starAudit.count).toBe(10);
  expect(starAudit.minW).toBeGreaterThanOrEqual(24);
  expect(starAudit.minH).toBeGreaterThanOrEqual(44);
  expect(starAudit.overlaps).toBe(0);

  // 4. Botão de remover estrelas >=44px de altura no mobile
  const clearStarsBox = await page.getByRole('button', { name: 'Remover estrelas' }).boundingBox();
  expect(clearStarsBox).not.toBeNull();
  expect(clearStarsBox!.height).toBeGreaterThanOrEqual(44);

  // 5. Sem overflow horizontal em 320px na rota com rótulo mais longo no dock
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/recomendacoes');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
