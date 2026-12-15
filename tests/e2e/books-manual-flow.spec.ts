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

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('cadastro manual mínimo e completo, recortes da Biblioteca com capa tipográfica, edição na ficha e exclusão com confirmação', async ({
  page,
}, testInfo) => {
  const isMobile = testInfo.project.name === 'mobile';
  await signIn(page);

  // 1. Navega para /adicionar pelo botão global '+' e cadastra Livro com campos mínimos
  if (isMobile) {
    await page.getByRole('link', { name: 'Adicionar Livro' }).first().click();
  } else {
    await page
      .getByRole('complementary', { name: 'Barra lateral' })
      .getByRole('link', { name: 'Adicionar Livro', exact: true })
      .click();
  }
  await expect(page).toHaveURL(/\/adicionar/);
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();

  await page.getByLabel(/^Título/).fill('Torto Arado');
  await page.getByLabel('Autor', { exact: true }).fill('Itamar Vieira Junior');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();

  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Torto Arado' })).toBeVisible();
  await expect(page.getByLabel('Situação de posse')).toHaveValue('no_acervo');
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('nao_iniciado');

  // 2. Cadastra segundo Livro completo (Lista de desejos, múltiplos Formatos, Gêneros base + livre, Mais detalhes)
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Pachinko');
  await page.getByLabel('Autor', { exact: true }).fill('Min Jin Lee');

  await page.getByRole('button', { name: 'Lista de desejos', exact: true }).click();
  await page.getByRole('button', { name: 'Lendo', exact: true }).click();
  await page.getByRole('button', { name: 'Físico', exact: true }).click();
  await page.getByRole('button', { name: 'E-book', exact: true }).click();
  await page.getByRole('button', { name: 'Audiobook', exact: true }).click();

  await page.getByRole('button', { name: 'Ficção literária', exact: true }).click();
  await page.getByRole('button', { name: 'Romance', exact: true }).click();
  await page.getByLabel('Novo Gênero personalizado').fill('Saga Histórica');
  await page.getByRole('button', { name: 'Adicionar Gênero' }).click();

  await page.getByRole('button', { name: /Mais detalhes/i }).click();
  await page.getByLabel('ISBN').fill('9788551006269');
  await page.getByLabel('Idioma').fill('Português');
  await page.getByLabel('Editora').fill('Intrínseca');
  await page.getByLabel('Ano de publicação').fill('2020');
  await page.getByLabel('Total de páginas').fill('528');
  await page
    .getByLabel('Sinopse')
    .fill('Uma narrativa familiar atravessando gerações entre a Coreia e o Japão.');

  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Pachinko' })).toBeVisible();
  await expect(page.getByText('Saga Histórica')).toBeVisible();
  await expect(page.getByText('Intrínseca')).toBeVisible();

  // 3. Verifica recortes Todos, Acervo e Lista de desejos em /biblioteca e capa tipográfica em degradê blush
  await page.goto('/biblioteca');
  await expect(page.getByRole('heading', { name: 'Biblioteca', exact: true })).toBeVisible();

  const bookList = page.getByRole('list', { name: 'Livros da Biblioteca' });
  await expect(bookList.getByRole('heading', { name: 'Torto Arado' })).toBeVisible();
  await expect(bookList.getByRole('heading', { name: 'Pachinko' })).toBeVisible();

  // Confirma degradê blush (#F3DCE4 -> #E7C1CE) na capa tipográfica de fallback
  const typographicCover = bookList.locator('[data-cover-type="typographic"]').first();
  await expect(typographicCover).toBeVisible();
  const coverBackground = await typographicCover.evaluate(
    (el) => getComputedStyle(el).backgroundImage,
  );
  expect(coverBackground).toContain('rgb(243, 220, 228)');
  expect(coverBackground).toContain('rgb(231, 193, 206)');

  // Recorte Acervo exibe apenas Torto Arado
  await page.getByRole('tab', { name: /Acervo/ }).click();
  await expect(bookList.getByRole('heading', { name: 'Torto Arado' })).toBeVisible();
  await expect(bookList.getByRole('heading', { name: 'Pachinko' })).toHaveCount(0);

  // Recorte Lista de desejos exibe apenas Pachinko
  await page.getByRole('tab', { name: /Lista de desejos/ }).click();
  await expect(bookList.getByRole('heading', { name: 'Pachinko' })).toBeVisible();
  await expect(bookList.getByRole('heading', { name: 'Torto Arado' })).toHaveCount(0);

  // 4. Abre Ficha do Livro de Torto Arado e verifica independência entre Situação de posse e Estado de leitura
  await page.getByRole('tab', { name: /Todos/ }).click();
  await bookList.getByRole('link', { name: /Torto Arado/ }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  await page.getByLabel('Estado de leitura').selectOption('lido');
  const closureDialog = page.getByRole('dialog', { name: 'Leitura concluída' });
  await expect(closureDialog).toBeVisible();
  await closureDialog.getByRole('button', { name: 'Agora não' }).click();
  await expect(closureDialog).toBeHidden();
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('lido');
  await expect(page.getByLabel('Situação de posse')).toHaveValue('no_acervo');

  await page.getByLabel('Situação de posse').selectOption('nao_possuo');
  await expect(page.getByLabel('Situação de posse')).toHaveValue('nao_possuo');
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('lido');

  await page.reload();
  await expect(page.getByLabel('Situação de posse')).toHaveValue('nao_possuo');
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('lido');

  // 5. Edita metadados na aba Detalhes e confirma persistência
  await page.getByRole('tab', { name: 'Detalhes', exact: true }).click();
  await page.getByLabel(/^Título/).fill('Torto Arado (Edição Especial)');
  await page.getByLabel('Editora').fill('Todavia');
  await page.getByLabel('Total de páginas').fill('264');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();

  await expect(page.getByRole('status')).toContainText('Detalhes do Livro atualizados');
  await expect(page.getByRole('heading', { name: 'Torto Arado (Edição Especial)' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Torto Arado (Edição Especial)' })).toBeVisible();
  await expect(page.getByText('Todavia')).toBeVisible();

  // 6. Exclui o Livro pelo menu '...' com diálogo de confirmação explícito
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Livro' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Avaliação, Anotações e vínculos com Prateleiras');

  // Cancelar mantém o Livro intacto
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Torto Arado (Edição Especial)' })).toBeVisible();

  // Confirmar exclusão remove o Livro e volta para /biblioteca
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Livro' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar exclusão' }).click();

  await expect(page).toHaveURL(/\/biblioteca$/);
  await expect(page.getByRole('status')).toContainText('excluído da Biblioteca');
  await expect(
    page.getByRole('list', { name: 'Livros da Biblioteca' }).getByRole('heading', {
      name: 'Torto Arado (Edição Especial)',
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('list', { name: 'Livros da Biblioteca' }).getByRole('heading', {
      name: 'Pachinko',
    }),
  ).toBeVisible();
});
