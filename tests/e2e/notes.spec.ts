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

test('CRUD de Anotações na Ficha do Livro, pré-preenchimento em Lendo, ordenação, filtro por tipo, preservação em transições e cascata', async ({
  page,
}) => {
  await signIn(page);

  // 1. Cria Livro em Lista de desejos / Não iniciado (com total de páginas para testar pré-preenchimento por página depois)
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Pachinko');
  await page.getByLabel('Autor', { exact: true }).fill('Min Jin Lee');
  await page.getByRole('button', { name: 'Lista de desejos', exact: true }).click();
  await page.getByRole('button', { name: /Mais detalhes/i }).click();
  await page.getByLabel('Total de páginas').fill('528');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  const pachinkoUrl = page.url();

  // Aba começa com contagem 0
  await expect(page.getByRole('tab', { name: 'Anotações (0)' })).toBeVisible();

  // 2. Cria primeira Anotação mesmo em Lista de desejos / Não iniciado via ação rápida "Anotar"
  await page.getByRole('button', { name: 'Anotar' }).click();
  const createDialog = page.getByRole('dialog', { name: 'Nova Anotação' });
  await expect(createDialog).toBeVisible();

  // Tipo padrão é Pensamento e referência começa vazia fora de Lendo
  await expect(
    createDialog.getByRole('button', { name: 'Pensamento', pressed: true }),
  ).toBeVisible();
  await expect(createDialog.getByLabel('Página de referência')).toHaveValue('');

  await createDialog
    .getByLabel('Texto da Anotação')
    .fill('Indicação especial para ler nas próximas férias.');
  await createDialog.getByRole('button', { name: 'Salvar Anotação' }).click();
  await expect(createDialog).toBeHidden();

  // Aba atualiza para Anotações (1), exibe o registro e NÃO exibe o filtro (há apenas Pensamentos)
  await expect(page.getByRole('tab', { name: 'Anotações (1)' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Filtrar Anotações por tipo' })).toHaveCount(0);
  const notesList = page.getByRole('list', { name: 'Lista de Anotações' });
  await expect(notesList.getByText('Indicação especial para ler nas próximas férias.')).toBeVisible();

  // 3. Muda para No acervo + Lendo e atualiza progresso para página 132
  await page.getByLabel('Situação de posse').selectOption('no_acervo');
  await page.getByLabel('Estado de leitura').selectOption('lendo');
  await page.getByRole('button', { name: /Progresso/ }).click();
  const progressDialog = page.getByRole('dialog', { name: 'Atualizar Progresso de leitura' });
  await progressDialog.getByLabel('Página atual').fill('132');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(progressDialog).toBeHidden();

  // 4. Abre "Anotar" em Lendo -> referência vem pré-preenchida com página 132 (e alternar unidade ajusta para 25%)
  await page.getByRole('button', { name: 'Anotar' }).click();
  const quoteDialog = page.getByRole('dialog', { name: 'Nova Anotação' });
  await expect(quoteDialog.getByLabel('Página de referência')).toHaveValue('132');
  await expect(quoteDialog).toContainText('Pré-preenchida com seu Progresso de leitura atual');

  await quoteDialog.getByRole('button', { name: 'Percentual (%)' }).click();
  await expect(quoteDialog.getByLabel('Percentual de referência (%)')).toHaveValue('25');
  await quoteDialog.getByRole('button', { name: 'Página' }).click();
  await expect(quoteDialog.getByLabel('Página de referência')).toHaveValue('132');

  // Edita a página pré-preenchida para 135 e marca tipo Citação
  await quoteDialog.getByRole('button', { name: 'Citação' }).click();
  await quoteDialog.getByLabel('Página de referência').fill('135');
  await quoteDialog
    .getByLabel('Texto da Anotação')
    .fill('A história nos falhou, mas não importa.');
  await quoteDialog.getByRole('button', { name: 'Salvar Anotação' }).click();
  await expect(quoteDialog).toBeHidden();

  await expect(page.getByRole('tab', { name: 'Anotações (2)' })).toBeVisible();

  // Ordenação da mais recente para a mais antiga (Citação p. 135 vem primeiro)
  const items = notesList.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('A história nos falhou, mas não importa.');
  await expect(items.nth(0)).toContainText('p. 135');
  await expect(items.nth(1)).toContainText('Indicação especial para ler nas próximas férias.');

  // Filtro Todas · Pensamentos · Citações aparece quando há ambos os tipos
  const filterGroup = page.getByRole('group', { name: 'Filtrar Anotações por tipo' });
  await expect(filterGroup).toBeVisible();

  await filterGroup.getByRole('button', { name: 'Pensamentos' }).click();
  await expect(items).toHaveCount(1);
  await expect(items.nth(0)).toContainText('Indicação especial para ler nas próximas férias.');

  await filterGroup.getByRole('button', { name: 'Citações' }).click();
  await expect(items).toHaveCount(1);
  await expect(items.nth(0)).toContainText('A história nos falhou, mas não importa.');

  // 5. Cria terceira Anotação (Pensamento) mesmo com filtro em Citações, limpando a referência pré-preenchida -> filtro volta a Todas e exibe o novo registro
  await page.getByRole('button', { name: 'Nova Anotação' }).click();
  const clearedRefDialog = page.getByRole('dialog', { name: 'Nova Anotação' });
  await expect(clearedRefDialog.getByLabel('Página de referência')).toHaveValue('132');
  await clearedRefDialog.getByRole('button', { name: 'Limpar' }).click();
  await expect(clearedRefDialog.getByLabel('Página de referência')).toHaveValue('');
  await clearedRefDialog
    .getByLabel('Texto da Anotação')
    .fill('Reflexão sem marcador de página.');
  await clearedRefDialog.getByRole('button', { name: 'Salvar Anotação' }).click();
  await expect(clearedRefDialog).toBeHidden();

  await expect(page.getByRole('tab', { name: 'Anotações (3)' })).toBeVisible();
  await expect(filterGroup.getByRole('button', { name: 'Todas', pressed: true })).toBeVisible();
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Reflexão sem marcador de página.');
  await expect(items.nth(0)).not.toContainText('p. 132');

  // 6. Edita a Anotação mais recente e exclui a mais antiga, validando persistência após recarregar
  await items.nth(0).getByRole('button', { name: 'Editar Anotação' }).click();
  const editDialog = page.getByRole('dialog', { name: 'Editar Anotação' });
  await editDialog
    .getByLabel('Texto da Anotação')
    .fill('Reflexão revisada com percentual.');
  await editDialog.getByRole('button', { name: 'Percentual (%)' }).click();
  await editDialog.getByLabel('Percentual de referência (%)').fill('28');
  await editDialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(editDialog).toBeHidden();

  await expect(items.nth(0)).toContainText('Reflexão revisada com percentual.');
  await expect(items.nth(0)).toContainText('28%');

  await items.nth(2).getByRole('button', { name: 'Excluir Anotação' }).click();
  const deleteNoteDialog = page.getByRole('dialog', { name: 'Excluir Anotação?' });
  await deleteNoteDialog.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(deleteNoteDialog).toBeHidden();
  await expect(page.getByRole('tab', { name: 'Anotações (2)' })).toBeVisible();

  await page.reload();
  await page.getByRole('tab', { name: 'Anotações (2)' }).click();
  await expect(notesList.getByRole('listitem')).toHaveCount(2);
  await expect(notesList.getByText('Reflexão revisada com percentual.')).toBeVisible();
  await expect(notesList.getByText('A história nos falhou, mas não importa.')).toBeVisible();

  // 7. Transições de Estado de leitura preservam integralmente as Anotações
  await page.getByLabel('Estado de leitura').selectOption('pausado');
  await page.getByLabel('Estado de leitura').selectOption('lido');
  await page.getByRole('dialog', { name: 'Leitura concluída' }).getByRole('button', { name: 'Agora não' }).click();
  await page.getByLabel('Estado de leitura').selectOption('lendo'); // Lido -> Lendo
  await page.getByLabel('Estado de leitura').selectOption('abandonado');
  await page.getByRole('dialog', { name: 'Pausa definitiva' }).getByRole('button', { name: 'Agora não' }).click();
  await page.getByLabel('Estado de leitura').selectOption('lendo'); // Abandonado -> Lendo

  await expect(page.getByRole('tab', { name: 'Anotações (2)' })).toBeVisible();
  await expect(notesList.getByRole('listitem')).toHaveCount(2);

  // 8. Livro sem total de páginas em Lendo pré-preenche percentual (%) e preserva suas Anotações quando Pachinko for excluído
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Circe');
  await page.getByLabel('Autor', { exact: true }).fill('Madeline Miller');
  await page.getByRole('button', { name: 'Lendo', exact: true }).click();
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  await page.getByRole('button', { name: /Progresso/ }).click();
  const percentProgressDialog = page.getByRole('dialog', { name: 'Atualizar Progresso de leitura' });
  await percentProgressDialog.getByLabel('Percentual concluído (%)').fill('45');
  await percentProgressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(percentProgressDialog).toBeHidden();

  await page.getByRole('button', { name: 'Anotar' }).click();
  const percentNoteDialog = page.getByRole('dialog', { name: 'Nova Anotação' });
  await expect(
    percentNoteDialog.getByRole('button', { name: 'Percentual (%)', pressed: true }),
  ).toBeVisible();
  await expect(percentNoteDialog.getByLabel('Percentual de referência (%)')).toHaveValue('45');
  await percentNoteDialog.getByLabel('Texto da Anotação').fill('Mitologia contada com empatia.');
  await percentNoteDialog.getByRole('button', { name: 'Salvar Anotação' }).click();
  await expect(percentNoteDialog).toBeHidden();
  await expect(page.getByRole('list', { name: 'Lista de Anotações' })).toContainText('45%');

  // 9. Exclui Pachinko e verifica remoção em cascata das suas Anotações (mantendo apenas a de Circe)
  await page.goto(pachinkoUrl);
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Livro' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page).toHaveURL(/\/biblioteca$/);

  const remainingNotes = await page.evaluate(async () => {
    const res = await fetch('/api/bootstrap');
    const data = (await res.json()) as { notes: Array<{ content: string }> };
    return data.notes.map((item) => item.content);
  });
  expect(remainingNotes).toEqual(['Mitologia contada com empatia.']);
});
