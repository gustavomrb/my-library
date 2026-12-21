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
