import { expect, test, type Page } from '@playwright/test';

const API_ORIGIN = process.env.E2E_API_ORIGIN ?? 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha', { exact: true }).fill(INITIAL_PASSWORD);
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

test('prefers-reduced-motion: substitui animate-spin, remove lift no hover de capas e zera transições de progresso', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Validação de hover e estilos computados no desktop');

  await login(page);

  const createRes = await page.request.post('/api/books', {
    data: {
      title: 'A Hora da Estrela',
      authors: ['Clarice Lispector'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 200,
      currentPage: 50,
    },
  });
  expect(createRes.ok()).toBe(true);

  await page.goto('/biblioteca');
  const coverLink = page.getByRole('link', { name: /A Hora da Estrela/ }).first();
  const coverLift = coverLink.locator('.book-cover-lift');
  await expect(coverLift).toBeVisible();

  // Normal motion: hover eleva a capa (-2px) e barra de progresso tem transição ativa
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await coverLink.hover();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const lift = document.querySelector('.book-cover-lift');
        return lift ? getComputedStyle(lift).transform : null;
      }),
    )
    .toBe('matrix(1, 0, 0, 1, 0, -2)');

  const normalStyles = await page.evaluate(() => {
    const bar = document.querySelector('[data-badge="reading-progress"] > div');
    const probe = document.createElement('span');
    probe.className = 'animate-spin';
    document.body.appendChild(probe);
    const spinAnim = getComputedStyle(probe).animationName;
    probe.remove();
    return {
      barDuration: bar ? getComputedStyle(bar).transitionDuration : null,
      spinAnim,
    };
  });
  expect(normalStyles.barDuration).not.toBe('0s');
  expect(normalStyles.spinAnim).toBe('spin');

  // Reduced motion: sem translate (usa opacidade sutil), sem spin (pulso suave), sem sweep de progresso
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await coverLink.hover();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const lift = document.querySelector('.book-cover-lift');
        return lift ? getComputedStyle(lift).opacity : null;
      }),
    )
    .toBe('0.88');

  const reducedStyles = await page.evaluate(() => {
    const lift = document.querySelector('.book-cover-lift');
    const bar = document.querySelector('[data-badge="reading-progress"] > div');
    const pagesBar = document.querySelector(
      'section[aria-label="Páginas lidas"] .progress-transition',
    );
    const probe = document.createElement('span');
    probe.className = 'animate-spin';
    document.body.appendChild(probe);
    const spinAnim = getComputedStyle(probe).animationName;
    probe.remove();
    return {
      transform: lift ? getComputedStyle(lift).transform : null,
      liftTransition: lift ? getComputedStyle(lift).transitionProperty : null,
      barTransition: bar ? getComputedStyle(bar).transitionProperty : null,
      barDuration: bar ? getComputedStyle(bar).transitionDuration : null,
      pagesTransition: pagesBar ? getComputedStyle(pagesBar).transitionProperty : null,
      pagesDuration: pagesBar ? getComputedStyle(pagesBar).transitionDuration : null,
      spinAnim,
    };
  });
  expect(reducedStyles.transform).toBe('none');
  expect(reducedStyles.liftTransition).toBe('opacity');
  expect(reducedStyles.barTransition).toBe('none');
  expect(reducedStyles.barDuration).toBe('0s');
  expect(reducedStyles.pagesTransition).toBe('none');
  expect(reducedStyles.pagesDuration).toBe('0s');
  expect(reducedStyles.spinAnim).toBe('reduced-motion-pulse');

  // Confirma ProgressRing (stroke-dashoffset) na Home e utilitários de transição
  await page.goto('/');
  await expect(page.getByRole('progressbar', { name: 'Progresso de leitura: 25%' })).toBeVisible();
  const homeReduced = await page.evaluate(() => {
    const ringCircle = document.querySelector('[role="progressbar"] circle.progress-transition');
    const transformProbe = document.createElement('span');
    transformProbe.className = 'transition-transform';
    const allProbe = document.createElement('span');
    allProbe.className = 'transition-all';
    document.body.append(transformProbe, allProbe);
    const transformTransition = getComputedStyle(transformProbe).transitionProperty;
    const allTransition = getComputedStyle(allProbe).transitionProperty;
    transformProbe.remove();
    allProbe.remove();
    return {
      ringTransition: ringCircle ? getComputedStyle(ringCircle).transitionProperty : null,
      ringDuration: ringCircle ? getComputedStyle(ringCircle).transitionDuration : null,
      transformTransition,
      allTransition,
    };
  });
  expect(homeReduced.ringTransition).toBe('none');
  expect(homeReduced.ringDuration).toBe('0s');
  expect(homeReduced.transformTransition).toBe('none');
  expect(homeReduced.allTransition).toBe('color, background-color, border-color, opacity, box-shadow');
});

test('LoginPage: landmark <main> e associação aria-invalid/aria-describedby nos erros de validação e autenticação', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Fluxo de teclado validado no desktop');

  await page.goto('/login');
  await expect(page.locator('main')).toHaveCount(1);

  const emailInput = page.getByLabel('E-mail');
  const passwordInput = page.getByLabel('Senha');
  const submitButton = page.getByRole('button', { name: 'Entrar' });

  // Submissão vazia: marca ambos os campos, associa aria-describedby ao alert e foca o e-mail
  await submitButton.click();
  const errorBanner = page.getByRole('alert');
  await expect(errorBanner).toBeVisible();
  const errorId = await errorBanner.getAttribute('id');
  expect(errorId).toBeTruthy();
  await expect(emailInput).toHaveAttribute('aria-invalid', 'true');
  await expect(emailInput).toHaveAttribute('aria-describedby', errorId!);
  await expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
  await expect(passwordInput).toHaveAttribute('aria-describedby', errorId!);
  await expect(emailInput).toBeFocused();

  // Editar e-mail limpa aria-invalid apenas do campo editado
  await emailInput.fill(USER_EMAIL);
  await expect(emailInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(passwordInput).toHaveAttribute('aria-invalid', 'true');

  // Apenas senha vazia foca o campo de senha
  await submitButton.click();
  await expect(emailInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
  await expect(passwordInput).toBeFocused();

  // Credenciais inválidas: servidor retorna erro associado aos dois campos
  await passwordInput.fill('SenhaErrada999!');
  await submitButton.click();
  await expect(errorBanner).toBeVisible();
  const authErrorId = await errorBanner.getAttribute('id');
  expect(authErrorId).toBeTruthy();
  await expect(emailInput).toHaveAttribute('aria-invalid', 'true');
  await expect(emailInput).toHaveAttribute('aria-describedby', authErrorId!);
  await expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
  await expect(passwordInput).toHaveAttribute('aria-describedby', authErrorId!);
});

test('WAI-ARIA tablist/menu: navegação por teclado, typeahead e restauração de foco nas 4 páginas', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Navegação por teclado validada no desktop');

  await login(page);

  // Semeia Livro vinculado a Série e Prateleira
  const createBookRes = await page.request.post('/api/books', {
    data: {
      title: 'Duna',
      authors: ['Frank Herbert'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 400,
      currentPage: 100,
      seriesName: 'Crônicas de Duna',
      seriesVolume: 1,
    },
  });
  expect(createBookRes.ok()).toBe(true);
  const { book } = (await createBookRes.json()) as { book: { id: string; seriesId: string } };

  const createShelfRes = await page.request.post('/api/shelves', {
    data: { name: 'Ficção Científica' },
  });
  expect(createShelfRes.ok()).toBe(true);
  const { shelf } = (await createShelfRes.json()) as { shelf: { id: string } };

  // 1. LibraryPage tablist
  await page.goto('/biblioteca');
  const todosTab = page.getByRole('tab', { name: /Todos/ });
  const acervoTab = page.getByRole('tab', { name: /Acervo/ });
  const seriesTab = page.getByRole('tab', { name: /Séries/ });
  await expect(todosTab).toHaveAttribute('tabindex', '0');
  await expect(acervoTab).toHaveAttribute('tabindex', '-1');

  const todosPanelId = await todosTab.getAttribute('aria-controls');
  expect(todosPanelId).toBeTruthy();
  await expect(page.locator(`#${todosPanelId}`)).toHaveAttribute('role', 'tabpanel');

  await todosTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(acervoTab).toBeFocused();
  await expect(acervoTab).toHaveAttribute('aria-selected', 'true');
  await expect(acervoTab).toHaveAttribute('tabindex', '0');
  await expect(todosTab).toHaveAttribute('tabindex', '-1');

  await page.keyboard.press('End');
  await expect(seriesTab).toBeFocused();
  await expect(seriesTab).toHaveAttribute('aria-selected', 'true');

  // Wrapping ArrowRight: Séries -> Todos
  await page.keyboard.press('ArrowRight');
  await expect(todosTab).toBeFocused();
  await expect(todosTab).toHaveAttribute('aria-selected', 'true');

  // Wrapping ArrowLeft: Todos -> Séries
  await page.keyboard.press('ArrowLeft');
  await expect(seriesTab).toBeFocused();
  await expect(seriesTab).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('Home');
  await expect(todosTab).toBeFocused();
  await expect(todosTab).toHaveAttribute('aria-selected', 'true');

  // Tab a partir da aba ativa entra no tabpanel
  await page.keyboard.press('Tab');
  const panelId = await todosTab.getAttribute('aria-controls');
  await expect(page.locator(`#${panelId}`)).toBeFocused();

  // 2. BookDetailPage tablist + menu
  await page.goto(`/livros/${book.id}`);
  const resumoTab = page.getByRole('tab', { name: 'Resumo & Avaliação' });
  const anotacoesTab = page.getByRole('tab', { name: /Anotações/ });
  const detalhesTab = page.getByRole('tab', { name: 'Detalhes' });

  await resumoTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(anotacoesTab).toBeFocused();
  await expect(anotacoesTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(detalhesTab).toBeFocused();
  await expect(detalhesTab).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(resumoTab).toBeFocused();
  await expect(resumoTab).toHaveAttribute('aria-selected', 'true');
  const resumoPanelId = await resumoTab.getAttribute('aria-controls');
  await expect(page.locator(`#${resumoPanelId}`)).toHaveAttribute('role', 'tabpanel');

  const bookMenuTrigger = page.getByRole('button', { name: 'Mais opções' });
  await bookMenuTrigger.focus();
  await page.keyboard.press('ArrowDown');
  const bookMenu = page.getByRole('menu', { name: 'Ações do Livro' });
  await expect(bookMenu).toBeVisible();
  await expect(bookMenuTrigger).toHaveAttribute('aria-controls', 'book-menu');
  await expect(bookMenu.getByRole('menuitem', { name: 'Trocar capa' })).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(bookMenu.getByRole('menuitem', { name: 'Escolher edição' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(bookMenu.getByRole('menuitem', { name: 'Excluir Livro' })).toBeFocused();
  // Wrap End -> ArrowDown -> first
  await page.keyboard.press('ArrowDown');
  await expect(bookMenu.getByRole('menuitem', { name: 'Trocar capa' })).toBeFocused();
  // Typeahead: 'i' -> Identificar série
  await page.keyboard.press('i');
  await expect(bookMenu.getByRole('menuitem', { name: 'Identificar Série' })).toBeFocused();
  // Escape fecha e restaura foco no botão gatilho
  await page.keyboard.press('Escape');
  await expect(bookMenu).toBeHidden();
  await expect(bookMenuTrigger).toBeFocused();

  // ArrowUp abre no último item
  await page.keyboard.press('ArrowUp');
  await expect(bookMenu.getByRole('menuitem', { name: 'Excluir Livro' })).toBeFocused();
  // Tab fecha o menu e avança para fora
  await page.keyboard.press('Tab');
  await expect(bookMenu).toBeHidden();
  await expect(bookMenuTrigger).not.toBeFocused();

  // Selecionar item que abre Dialog restaura foco no gatilho ao fechar o Dialog
  await bookMenuTrigger.focus();
  await page.keyboard.press('Enter');
  await expect(bookMenu.getByRole('menuitem', { name: 'Trocar capa' })).toBeFocused();
  await page.keyboard.press('Enter');
  const coverDialog = page.getByRole('dialog');
  await expect(coverDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(coverDialog).toBeHidden();
  await expect(bookMenuTrigger).toBeFocused();

  // 3. ShelfDetailPage menu
  await page.goto(`/biblioteca/prateleiras/${shelf.id}`);
  const shelfMenuTrigger = page.getByRole('button', { name: 'Mais opções' });
  await shelfMenuTrigger.focus();
  await page.keyboard.press('ArrowDown');
  const shelfMenu = page.getByRole('menu', { name: 'Ações da Prateleira' });
  await expect(shelfMenu.getByRole('menuitem', { name: 'Renomear Prateleira' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(shelfMenu.getByRole('menuitem', { name: 'Excluir Prateleira' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(shelfMenu).toBeHidden();
  await expect(shelfMenuTrigger).toBeFocused();

  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  const renameShelfDialog = page.getByRole('dialog');
  await expect(renameShelfDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(renameShelfDialog).toBeHidden();
  await expect(shelfMenuTrigger).toBeFocused();

  // 4. SeriesDetailPage menu
  await page.goto(`/biblioteca/series/${book.seriesId}`);
  const seriesMenuTrigger = page.getByRole('button', { name: 'Mais opções da Série' });
  await seriesMenuTrigger.focus();
  await page.keyboard.press('ArrowDown');
  const seriesMenu = page.getByRole('menu', { name: 'Ações da Série' });
  await expect(
    seriesMenu.getByRole('menuitem', { name: 'Atualizar volumes conhecidos' }),
  ).toBeFocused();
  await page.keyboard.press('r');
  await expect(seriesMenu.getByRole('menuitem', { name: 'Renomear Série' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(seriesMenu).toBeHidden();
  await expect(seriesMenuTrigger).toBeFocused();

  await page.keyboard.press('ArrowUp');
  await expect(seriesMenu.getByRole('menuitem', { name: 'Renomear Série' })).toBeFocused();
  await page.keyboard.press('Enter');
  const renameSeriesDialog = page.getByRole('dialog');
  await expect(renameSeriesDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(renameSeriesDialog).toBeHidden();
  await expect(seriesMenuTrigger).toBeFocused();
});

test('DatePickerInput: aria-describedby de erro, grade WAI-ARIA por teclado, trap de Tab e restauração de foco', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Navegação por teclado validada no desktop');

  await login(page);

  const createRes = await page.request.post('/api/books', {
    data: {
      title: 'Grande Sertão: Veredas',
      authors: ['João Guimarães Rosa'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      startedAt: '2026-01-15',
    },
  });
  expect(createRes.ok()).toBe(true);
  const { book } = (await createRes.json()) as { book: { id: string } };

  await page.goto(`/livros/${book.id}`);
  const startDateInput = page.getByLabel('Data de início', { exact: true });

  // 1. Erro inline conectado via aria-describedby
  await startDateInput.fill('32/13/2026');
  await expect(startDateInput).toHaveAttribute('aria-invalid', 'true');
  const errorId = await startDateInput.getAttribute('aria-describedby');
  expect(errorId).toBeTruthy();
  const errorAlert = page.locator(`#${errorId}`);
  await expect(errorAlert).toBeVisible();
  await expect(errorAlert).toHaveAttribute('role', 'alert');

  // Restaura data válida
  await startDateInput.fill('15/01/2026');
  await expect(startDateInput).not.toHaveAttribute('aria-invalid', 'true');

  // 2. Abrir pelo botão de calendário foca o dia selecionado e restaura no botão ao pressionar Escape
  const openButton = page.getByRole('button', { name: 'Abrir calendário de data de início' });
  await openButton.focus();
  await openButton.click();

  const calendar = page.getByRole('dialog', { name: 'Calendário de data de início' });
  await expect(calendar).toBeVisible();
  await expect(calendar.getByRole('grid')).toBeVisible();
  await expect(calendar.getByRole('button', { name: '15 de janeiro de 2026' })).toBeFocused();

  // Navegação por setas na grade e virada de mês com PageDown
  await page.keyboard.press('ArrowRight');
  await expect(calendar.getByRole('button', { name: '16 de janeiro de 2026' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(calendar.getByRole('button', { name: '23 de janeiro de 2026' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(calendar.getByRole('button', { name: '18 de janeiro de 2026' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(calendar.getByRole('button', { name: '24 de janeiro de 2026' })).toBeFocused();
  await page.keyboard.press('PageDown');
  await expect(calendar.getByRole('button', { name: '24 de fevereiro de 2026' })).toBeFocused();

  // Tab permanece preso dentro do calendário
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const insideCalendar = await calendar.evaluate((el) => el.contains(document.activeElement));
    expect(insideCalendar).toBe(true);
  }

  // Escape fecha e restaura foco no botão que abriu
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(openButton).toBeFocused();

  // 3. Abrir via ArrowDown no input foca o dia e selecioná-lo com Enter restaura foco no input
  await startDateInput.focus();
  await page.keyboard.press('ArrowDown');
  await expect(calendar).toBeVisible();
  await expect(calendar.getByRole('button', { name: '15 de janeiro de 2026' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(calendar).toBeHidden();
  await expect(startDateInput).toHaveValue('16/01/2026');
  await expect(startDateInput).toBeFocused();
});

test('pointerdown: fecha todos os 5 overlays ao tocar fora e mantém aberto ao tocar dentro', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'DesktopFilterBar só existe em >=768px');

  await login(page);

  const createBookRes = await page.request.post('/api/books', {
    data: {
      title: 'Capitães da Areia',
      authors: ['Jorge Amado'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      startedAt: '2026-02-01',
      seriesName: 'Romances da Bahia',
      seriesVolume: 1,
    },
  });
  expect(createBookRes.ok()).toBe(true);
  const { book } = (await createBookRes.json()) as { book: { id: string; seriesId: string } };

  const createShelfRes = await page.request.post('/api/shelves', {
    data: { name: 'Clássicos BR' },
  });
  expect(createShelfRes.ok()).toBe(true);
  const { shelf } = (await createShelfRes.json()) as { shelf: { id: string } };

  const dispatchPointerDownOutside = () =>
    page.evaluate(() => {
      document.body.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }),
      );
    });

  // 1. LibraryFiltersPanel (DesktopFilterBar dropdown)
  await page.goto('/biblioteca');
  const filterTrigger = page.getByRole('button', { name: /Situação de posse/ });
  await filterTrigger.click();
  const filterGroup = page.getByRole('group', { name: 'Filtrar por Situação de posse' });
  await expect(filterGroup).toBeVisible();
  await filterGroup.dispatchEvent('pointerdown', { bubbles: true, pointerType: 'touch' });
  await expect(filterGroup).toBeVisible();
  await dispatchPointerDownOutside();
  await expect(filterGroup).toBeHidden();

  // 2. DatePickerInput popover + 3. BookDetailPage menu
  await page.goto(`/livros/${book.id}`);
  await page.getByRole('button', { name: 'Abrir calendário de data de início' }).click();
  const calendar = page.getByRole('dialog', { name: 'Calendário de data de início' });
  await expect(calendar).toBeVisible();
  await calendar.dispatchEvent('pointerdown', { bubbles: true, pointerType: 'touch' });
  await expect(calendar).toBeVisible();
  await dispatchPointerDownOutside();
  await expect(calendar).toBeHidden();

  await page.getByRole('button', { name: 'Mais opções' }).click();
  const bookMenu = page.getByRole('menu', { name: 'Ações do Livro' });
  await expect(bookMenu).toBeVisible();
  await bookMenu.dispatchEvent('pointerdown', { bubbles: true, pointerType: 'touch' });
  await expect(bookMenu).toBeVisible();
  await dispatchPointerDownOutside();
  await expect(bookMenu).toBeHidden();

  // 4. ShelfDetailPage menu
  await page.goto(`/biblioteca/prateleiras/${shelf.id}`);
  await page.getByRole('button', { name: 'Mais opções' }).click();
  const shelfMenu = page.getByRole('menu', { name: 'Ações da Prateleira' });
  await expect(shelfMenu).toBeVisible();
  await shelfMenu.dispatchEvent('pointerdown', { bubbles: true, pointerType: 'touch' });
  await expect(shelfMenu).toBeVisible();
  await dispatchPointerDownOutside();
  await expect(shelfMenu).toBeHidden();

  // 5. SeriesDetailPage menu
  await page.goto(`/biblioteca/series/${book.seriesId}`);
  await page.getByRole('button', { name: 'Mais opções da Série' }).click();
  const seriesMenu = page.getByRole('menu', { name: 'Ações da Série' });
  await expect(seriesMenu).toBeVisible();
  await seriesMenu.dispatchEvent('pointerdown', { bubbles: true, pointerType: 'touch' });
  await expect(seriesMenu).toBeVisible();
  await dispatchPointerDownOutside();
  await expect(seriesMenu).toBeHidden();
});

test('mobile: alvos >=44px em links de voltar, Ver todos, Sincronizar e botões de banners inline', async ({
  page,
  context,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Validação exclusiva do viewport mobile');

  await login(page);

  const createBookRes = await page.request.post('/api/books', {
    data: {
      title: 'Vidas Secas',
      authors: ['Graciliano Ramos'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      totalPages: 180,
      currentPage: 180,
      seriesName: 'Ciclo da Seca',
      seriesVolume: 1,
    },
  });
  expect(createBookRes.ok()).toBe(true);
  const { book } = (await createBookRes.json()) as { book: { id: string; seriesId: string } };

  const createShelfRes = await page.request.post('/api/shelves', {
    data: { name: 'Regionalismo' },
  });
  expect(createShelfRes.ok()).toBe(true);
  const { shelf } = (await createShelfRes.json()) as { shelf: { id: string } };

  const expectMinHeight44 = async (locator: ReturnType<Page['getByRole']>) => {
    await expect(locator).toBeVisible();
    const box = await locator.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  };

  // HomePage: "Ver todos"
  await page.goto('/');
  await expectMinHeight44(page.getByRole('link', { name: 'Ver todos' }));

  // AddBookPage: "Voltar para Biblioteca"
  await page.goto('/adicionar');
  await expectMinHeight44(page.getByRole('link', { name: 'Voltar para Biblioteca' }));

  // BookDetailPage: back link + banner de 100% ("Marcar como Lido")
  await page.goto(`/livros/${book.id}`);
  await expectMinHeight44(page.getByRole('link', { name: 'Voltar para Biblioteca' }));
  await expectMinHeight44(page.getByRole('button', { name: 'Marcar como Lido' }));

  // SeriesDetailPage: "Voltar para Séries"
  await page.goto(`/biblioteca/series/${book.seriesId}`);
  await expectMinHeight44(page.getByRole('link', { name: 'Voltar para Séries' }));

  // ShelfDetailPage: "Voltar para Prateleiras"
  await page.goto(`/biblioteca/prateleiras/${shelf.id}`);
  await expectMinHeight44(page.getByRole('link', { name: 'Voltar para Prateleiras' }));

  // AppShell: botão "Sincronizar" com item pendente no outbox enquanto online
  // Navega via link interno a partir de /livros/:id para manter os chunks lazy em memória offline
  await page.goto(`/livros/${book.id}`);
  await page.getByRole('link', { name: 'Adicionar Livro' }).click();
  await page.getByRole('button', { name: /Cadastrar manualmente/ }).click();
  await context.setOffline(true);
  await page.getByLabel(/^Título/).fill('Livro Pendente');
  await page.getByLabel('Autor', { exact: true }).fill('Autora Teste');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page.getByTestId('sync-status-indicator')).toContainText('1 alteração pendente');

  await context.route('**/api/books*', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Servidor indisponível' }),
      });
      return;
    }
    await route.continue();
  });
  await context.setOffline(false);
  await expect(page.getByTestId('sync-status-indicator')).toContainText('1 alteração pendente');
  const syncButton = page.getByRole('button', { name: 'Sincronizar' });
  await expectMinHeight44(syncButton);

  // Sem overflow horizontal em 320px com o indicador de sincronização visível
  await page.setViewportSize({ width: 320, height: 568 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await context.unroute('**/api/books*');
});

test('SettingsPage: required, aria-invalid e aria-describedby nos formulários de nome e senha', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Validação de atributos de formulário no desktop');

  await login(page);
  await page.goto('/configuracoes');

  // Formulário 1: Nome da leitora
  const nameInput = page.getByLabel('Nome exibido');
  await expect(nameInput).toHaveAttribute('required', '');

  await nameInput.fill('   ');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  const nameAlert = page.locator('#settings-name-status');
  await expect(nameAlert).toHaveAttribute('role', 'alert');
  await expect(nameAlert).toContainText('Informe seu nome.');
  await expect(nameInput).toHaveAttribute('aria-invalid', 'true');
  await expect(nameInput).toHaveAttribute('aria-describedby', 'settings-name-status');
  await expect(nameInput).toBeFocused();

  await nameInput.fill('Clara');
  await expect(nameInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(nameInput).not.toHaveAttribute('aria-describedby', /.+/);

  // Formulário 2: Alterar senha
  const currentPasswordInput = page.getByLabel('Senha atual');
  const newPasswordInput = page.getByLabel('Nova senha', { exact: true });
  const confirmPasswordInput = page.getByLabel('Confirmar nova senha');
  const changePasswordButton = page.getByRole('button', { name: 'Alterar senha' });

  await expect(currentPasswordInput).toHaveAttribute('required', '');
  await expect(newPasswordInput).toHaveAttribute('required', '');
  await expect(confirmPasswordInput).toHaveAttribute('required', '');

  // Senha atual vazia
  await changePasswordButton.click();
  const passwordAlert = page.locator('#settings-password-status');
  await expect(passwordAlert).toHaveAttribute('role', 'alert');
  await expect(currentPasswordInput).toHaveAttribute('aria-invalid', 'true');
  await expect(currentPasswordInput).toHaveAttribute('aria-describedby', 'settings-password-status');
  await expect(newPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(confirmPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(currentPasswordInput).toBeFocused();

  await currentPasswordInput.fill('SenhaErrada123!');
  await expect(currentPasswordInput).not.toHaveAttribute('aria-invalid', 'true');

  // Nova senha curta
  await newPasswordInput.fill('1234');
  await changePasswordButton.click();
  await expect(newPasswordInput).toHaveAttribute('aria-invalid', 'true');
  await expect(newPasswordInput).toHaveAttribute('aria-describedby', 'settings-password-status');
  await expect(currentPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(confirmPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(newPasswordInput).toBeFocused();

  // Confirmação divergente
  await newPasswordInput.fill('NovaSenha123!');
  await expect(newPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
  await confirmPasswordInput.fill('OutraSenha123!');
  await changePasswordButton.click();
  await expect(confirmPasswordInput).toHaveAttribute('aria-invalid', 'true');
  await expect(confirmPasswordInput).toHaveAttribute('aria-describedby', 'settings-password-status');
  await expect(confirmPasswordInput).toBeFocused();

  // Erro do servidor: senha atual incorreta
  await confirmPasswordInput.fill('NovaSenha123!');
  await expect(confirmPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
  await changePasswordButton.click();
  await expect(passwordAlert).toContainText('Senha atual incorreta.');
  await expect(currentPasswordInput).toHaveAttribute('aria-invalid', 'true');
  await expect(currentPasswordInput).toHaveAttribute('aria-describedby', 'settings-password-status');
  await expect(newPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
  await expect(confirmPasswordInput).not.toHaveAttribute('aria-invalid', 'true');
});

test('HomeInlineSearch e BarcodeScannerModal: hierarquia de headings e overlay role="status" aria-live="polite"', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Verificação semântica no desktop');

  await page.addInitScript(() => {
    let activeSessionId = 0;
    let nextSessionId = 0;
    let currentOnDetected: ((code: string) => void) | null = null;
    (window as unknown as Record<string, unknown>).__BARCODE_SCANNER_STUB__ = {
      async start({ onDetected }: { onDetected: (code: string) => void }) {
        const sessionId = ++nextSessionId;
        activeSessionId = sessionId;
        currentOnDetected = onDetected;
        return {
          stop() {
            if (activeSessionId === sessionId) {
              activeSessionId = 0;
              currentOnDetected = null;
            }
          },
        };
      },
    };
    (window as unknown as Record<string, unknown>).__emitTestBarcode__ = (code: string) => {
      if (!activeSessionId || !currentOnDetected) {
        throw new Error('Scanner stub inactive');
      }
      const cb = currentOnDetected;
      activeSessionId = 0;
      currentOnDetected = null;
      cb(code);
    };
    (window as unknown as Record<string, unknown>).__isTestScannerActive__ = () =>
      activeSessionId !== 0;
  });

  await login(page);

  await page.request.post('/api/books', {
    data: {
      title: 'Duna',
      authors: ['Frank Herbert'],
      ownershipStatus: 'no_acervo',
      readingStatus: 'nao_iniciado',
    },
  });

  // 1. HomeInlineSearch: h1 -> h2 -> h3 sem salto
  await page.goto('/');
  await page.getByLabel('Buscar na Biblioteca').fill('Duna');
  const resultsRegion = page.getByRole('region', { name: 'Resultados da busca rápida' });
  await expect(resultsRegion).toBeVisible();
  await expect(resultsRegion.locator('h2')).toContainText('Na sua Biblioteca (1)');
  await expect(resultsRegion.locator('h3')).toContainText('Duna');

  const headingLevels = await page.locator('main h1, main h2, main h3, main h4').evaluateAll((els) =>
    els.map((el) => Number(el.tagName.slice(1))),
  );
  for (let i = 1; i < headingLevels.length; i++) {
    const prev = headingLevels[i - 1];
    const curr = headingLevels[i];
    if (prev !== undefined && curr !== undefined) {
      expect(curr).toBeLessThanOrEqual(prev + 1);
    }
  }

  // 2. BarcodeScannerModal: overlay de consulta com role="status" e aria-live="polite"
  let releaseLookup!: () => void;
  const lookupGate = new Promise<void>((resolve) => {
    releaseLookup = resolve;
  });
  await page.route('**/api/books/isbn/9788576573135', async (route) => {
    await lookupGate;
    await route.continue();
  });

  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Escanear código de barras' }).click();
  await expect(page.getByRole('dialog', { name: 'Escanear código de barras' })).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() =>
        Boolean((window as unknown as Record<string, () => boolean>).__isTestScannerActive__?.()),
      ),
    )
    .toBe(true);

  await page.evaluate(() => {
    (window as unknown as Record<string, (c: string) => void>).__emitTestBarcode__?.(
      '9788576573135',
    );
  });

  const lookupStatus = page
    .getByRole('dialog', { name: 'Escanear código de barras' })
    .getByRole('status');
  await expect(lookupStatus).toBeVisible();
  await expect(lookupStatus).toHaveAttribute('aria-live', 'polite');
  await expect(lookupStatus).toContainText('Consultando ISBN 9788576573135 nas bases externas...');

  releaseLookup();
  await expect(page.getByRole('heading', { name: 'Confirmar Livro' })).toBeVisible();
});
