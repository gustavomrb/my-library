import { expect, test } from '@playwright/test';

const API_ORIGIN = 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';
const NEW_PASSWORD = 'NovaSenhaSegura456!';

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('autenticação privada, navegação responsiva e configurações de conta', async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === 'mobile';

  // 1. Sem sessão redireciona para /login e não exibe links públicos de cadastro ou recuperação
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Biblioteca Pessoal' })).toBeVisible();
  await expect(page.getByRole('link', { name: /cadastr|criar conta|esqueci|recuperar/i })).toHaveCount(
    0,
  );

  // 2. Tentativa com senha incorreta mostra erro em PT-BR
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha').fill('SenhaErrada999!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');

  // 3. Login válido redireciona para / com saudação personalizada e persiste após reload
  await page.getByLabel('Senha').fill(INITIAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Olá, Clara' })).toBeVisible();

  // Confirma tokens Soft Modern aplicados no modo claro
  const bgColor = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
  );
  expect(bgColor.toUpperCase()).toBe('#FAF4F6');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Olá, Clara' })).toBeVisible();

  // 4. Navegação responsiva pelas 3 áreas + botão '+' + Configurações
  if (isMobile) {
    const dock = page.getByRole('navigation', { name: 'Navegação inferior' });
    await expect(dock).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Barra lateral' })).toBeHidden();

    // No dock mobile, apenas o item ativo expande o texto visível
    const inicioLabel = dock.getByRole('link', { name: 'Início' }).locator('span');
    const bibliotecaLabel = dock.getByRole('link', { name: 'Biblioteca' }).locator('span');
    await expect(inicioLabel).not.toHaveClass(/sr-only/);
    await expect(bibliotecaLabel).toHaveClass(/sr-only/);

    await dock.getByRole('link', { name: 'Biblioteca' }).click();
    await expect(page).toHaveURL(/\/biblioteca$/);
    await expect(page.getByRole('heading', { name: 'Biblioteca', exact: true })).toBeVisible();
    await expect(bibliotecaLabel).not.toHaveClass(/sr-only/);

    await dock.getByRole('link', { name: 'Recomendações' }).click();
    await expect(page).toHaveURL(/\/recomendacoes$/);
    await expect(page.getByRole('heading', { name: 'Recomendações', exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Adicionar Livro' }).click();
    await expect(page).toHaveURL(/\/adicionar$/);
    await expect(page.getByRole('heading', { name: 'Adicionar Livro' })).toBeVisible();

    await dock.getByRole('link', { name: 'Início' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('link', { name: 'Configurações' }).click();
    await expect(page).toHaveURL(/\/configuracoes$/);
  } else {
    const sidebar = page.getByRole('complementary', { name: 'Barra lateral' });
    await expect(sidebar).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navegação inferior' })).toBeHidden();

    const mainNav = sidebar.getByRole('navigation', { name: 'Navegação principal' });
    await mainNav.getByRole('link', { name: 'Biblioteca', exact: true }).click();
    await expect(page).toHaveURL(/\/biblioteca$/);
    await expect(page.getByRole('heading', { name: 'Biblioteca', exact: true })).toBeVisible();

    await mainNav.getByRole('link', { name: 'Recomendações', exact: true }).click();
    await expect(page).toHaveURL(/\/recomendacoes$/);
    await expect(page.getByRole('heading', { name: 'Recomendações', exact: true })).toBeVisible();

    await sidebar.getByRole('link', { name: 'Adicionar Livro', exact: true }).click();
    await expect(page).toHaveURL(/\/adicionar$/);
    await expect(page.getByRole('heading', { name: 'Adicionar Livro' })).toBeVisible();

    await sidebar.getByRole('link', { name: 'Configurações', exact: true }).click();
    await expect(page).toHaveURL(/\/configuracoes$/);
  }

  // 5. Atualiza o nome em /configuracoes e verifica saudação atualizada em /
  await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible();
  await page.getByLabel('Nome exibido').fill('Beatriz');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await expect(page.getByRole('status')).toContainText('Nome atualizado com sucesso');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Olá, Beatriz' })).toBeVisible();

  // 6. Altera a senha em /configuracoes
  await page.goto('/configuracoes');
  await page.getByLabel('Senha atual').fill(INITIAL_PASSWORD);
  await page.getByLabel('Nova senha', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirmar nova senha').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  await expect(page.getByRole('status')).toContainText('Senha alterada com sucesso');

  // 7. Sai da conta, redireciona para /login e bloqueia retorno a /
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);

  // 8. Senha antiga não entra mais e nova senha entra com nome atualizado
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha').fill(INITIAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');

  await page.getByLabel('Senha').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Olá, Beatriz' })).toBeVisible();
});
