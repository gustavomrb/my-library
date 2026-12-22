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

test('Prateleiras livres sem pré-criação, unicidade normalizada, gestão em lote, vínculo no cadastro/ficha, preservação de Livros e cascata', async ({
  page,
}) => {
  await signIn(page);

  // 1. Biblioteca inicia sem Prateleiras pré-criadas
  await page.goto('/biblioteca');
  await page.getByRole('tab', { name: /Prateleiras/ }).click();
  await expect(page.getByRole('heading', { name: 'Nenhuma Prateleira criada ainda' })).toBeVisible();

  // 2. Cria primeira Prateleira e verifica bloqueio de duplicidade normalizada (maiúsculas/acentos)
  await page.getByRole('button', { name: 'Criar primeira Prateleira' }).click();
  const createDialog = page.getByRole('dialog', { name: 'Nova Prateleira' });
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel('Nome da Prateleira').fill('Clássicos de Verão');
  await createDialog.getByRole('button', { name: 'Criar Prateleira' }).click();
  await expect(createDialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Clássicos de Verão' })).toBeVisible();

  await page.getByRole('button', { name: 'Nova Prateleira' }).click();
  const duplicateDialog = page.getByRole('dialog', { name: 'Nova Prateleira' });
  await duplicateDialog.getByLabel('Nome da Prateleira').fill('classicos de verao');
  await duplicateDialog.getByRole('button', { name: 'Criar Prateleira' }).click();
  await expect(duplicateDialog.getByRole('alert')).toContainText(
    'Já existe uma Prateleira com esse nome.',
  );

  // Cria segunda Prateleira válida
  await duplicateDialog.getByLabel('Nome da Prateleira').fill('Literatura Brasileira');
  await duplicateDialog.getByRole('button', { name: 'Criar Prateleira' }).click();
  await expect(duplicateDialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Literatura Brasileira' })).toBeVisible();

  // 3. Cadastra Livro vinculando múltiplas Prateleiras diretamente no cadastro (/adicionar)
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Torto Arado');
  await page.getByLabel('Autor', { exact: true }).fill('Itamar Vieira Junior');
  const addShelvesGroup = page.getByRole('group', { name: 'Selecionar Prateleiras' });
  await addShelvesGroup.getByRole('button', { name: 'Clássicos de Verão' }).click();
  await addShelvesGroup.getByRole('button', { name: 'Literatura Brasileira' }).click();
  await page.getByRole('button', { name: 'Salvar Livro' }).click();

  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  const detailShelves = page.getByRole('region', { name: 'Prateleiras do Livro' });
  await expect(
    detailShelves.getByRole('button', { name: 'Clássicos de Verão', pressed: true }),
  ).toBeVisible();
  await expect(
    detailShelves.getByRole('button', { name: 'Literatura Brasileira', pressed: true }),
  ).toBeVisible();

  // Cadastra mais dois Livros e vincula um deles pela Ficha do Livro
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Pachinko');
  await page.getByLabel('Autor', { exact: true }).fill('Min Jin Lee');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  const pachinkoUrl = page.url();

  // Vincula e desvincula na Ficha do Livro
  await page
    .getByRole('region', { name: 'Prateleiras do Livro' })
    .getByRole('button', { name: 'Literatura Brasileira' })
    .click();
  await expect(
    page
      .getByRole('region', { name: 'Prateleiras do Livro' })
      .getByRole('button', { name: 'Literatura Brasileira', pressed: true }),
  ).toBeVisible();
  await page
    .getByRole('region', { name: 'Prateleiras do Livro' })
    .getByRole('button', { name: 'Literatura Brasileira' })
    .click();
  await expect(
    page
      .getByRole('region', { name: 'Prateleiras do Livro' })
      .getByRole('button', { name: 'Literatura Brasileira', pressed: false }),
  ).toBeVisible();

  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('A Hora da Estrela');
  await page.getByLabel('Autor', { exact: true }).fill('Clarice Lispector');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  // 4. Abre /biblioteca/prateleiras/:id, renomeia validando unicidade e usa "Gerenciar livros" em lote
  await page.goto('/biblioteca?secao=prateleiras');
  await page.getByRole('link', { name: /Clássicos de Verão/ }).click();
  await expect(page).toHaveURL(/\/biblioteca\/prateleiras\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Clássicos de Verão' })).toBeVisible();
  await expect(page.getByText('1 Livro', { exact: true })).toBeVisible();

  // Menu '...' -> Renomear Prateleira (conflito normalizado + renomeação válida)
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Renomear Prateleira' }).click();
  const renameDialog = page.getByRole('dialog', { name: 'Renomear Prateleira' });
  await renameDialog.getByLabel('Nome da Prateleira').fill('LITERATURA BRASILEIRA');
  await renameDialog.getByRole('button', { name: 'Salvar nome' }).click();
  await expect(renameDialog.getByRole('alert')).toContainText(
    'Já existe uma Prateleira com esse nome.',
  );

  await renameDialog.getByLabel('Nome da Prateleira').fill('Clássicos Favoritos');
  await renameDialog.getByRole('button', { name: 'Salvar nome' }).click();
  await expect(renameDialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Clássicos Favoritos' })).toBeVisible();

  const shelfUrl = page.url();

  // Gestão em lote com "Gerenciar livros": busca sem acento, adiciona Pachinko e A Hora da Estrela e remove Torto Arado de uma só vez
  await page.getByRole('button', { name: 'Gerenciar Livros' }).click();
  const manageDialog = page.getByRole('dialog', { name: 'Gerenciar Livros' });
  await expect(manageDialog).toBeVisible();

  // Busca por "estrela" e marca A Hora da Estrela
  await manageDialog.getByLabel('Buscar Livros na Biblioteca').fill('estrela');
  await manageDialog.getByRole('checkbox', { name: /A Hora da Estrela/ }).check();

  // Limpa busca, desmarca Torto Arado e marca Pachinko
  await manageDialog.getByLabel('Buscar Livros na Biblioteca').fill('');
  await manageDialog.getByRole('checkbox', { name: /Torto Arado/ }).uncheck();
  await manageDialog.getByRole('checkbox', { name: /Pachinko/ }).check();

  await manageDialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(manageDialog).toBeHidden();

  const shelfBookList = page.getByRole('list', { name: 'Livros da Prateleira' });
  await expect(page.getByText('2 Livros', { exact: true })).toBeVisible();
  await expect(shelfBookList.getByRole('heading', { name: 'Pachinko' })).toBeVisible();
  await expect(shelfBookList.getByRole('heading', { name: 'A Hora da Estrela' })).toBeVisible();
  await expect(shelfBookList.getByRole('heading', { name: 'Torto Arado' })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Clássicos Favoritos' })).toBeVisible();
  await expect(page.getByText('2 Livros', { exact: true })).toBeVisible();

  // 5. Excluir o Livro "Pachinko" limpa automaticamente seus vínculos em book_shelves
  await page.goto(pachinkoUrl);
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Livro' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page).toHaveURL(/\/biblioteca$/);

  await page.goto(shelfUrl);
  await expect(page.getByText('1 Livro', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Livros da Prateleira' }).getByRole('heading', {
      name: 'Pachinko',
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('list', { name: 'Livros da Prateleira' }).getByRole('heading', {
      name: 'A Hora da Estrela',
    }),
  ).toBeVisible();

  // 6. Excluir a Prateleira exige confirmação explícita e preserva todos os Livros na Biblioteca
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Prateleira' }).click();
  const deleteShelfDialog = page.getByRole('dialog', { name: 'Excluir Prateleira?' });
  await expect(deleteShelfDialog).toBeVisible();
  await expect(deleteShelfDialog).toContainText('permanecem intactos na sua Biblioteca');

  // Cancelar mantém a Prateleira
  await deleteShelfDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(deleteShelfDialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Clássicos Favoritos' })).toBeVisible();

  // Confirmar exclusão remove a Prateleira, mas mantém A Hora da Estrela e Torto Arado na Biblioteca
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Prateleira' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar exclusão' }).click();

  await expect(page).toHaveURL(/\/biblioteca\?secao=prateleiras$/);
  await expect(page.getByRole('status')).toContainText('Seus Livros permanecem na Biblioteca');
  await expect(page.getByRole('heading', { name: 'Clássicos Favoritos' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Literatura Brasileira' })).toBeVisible();

  // Recorte Todos ainda exibe os dois Livros restantes intactos
  await page.getByRole('tab', { name: /Todos/ }).click();
  const allBooks = page.getByRole('list', { name: 'Livros da Biblioteca' });
  await expect(allBooks.getByRole('heading', { name: 'A Hora da Estrela' })).toBeVisible();
  await expect(allBooks.getByRole('heading', { name: 'Torto Arado' })).toBeVisible();
});
