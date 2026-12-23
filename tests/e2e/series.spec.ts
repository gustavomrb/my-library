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

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('detecção em segundo plano em /adicionar, busca por Série, ordenação decimal, ações de volume faltante, dispensa, fusão ao renomear e remoção de Série órfã', async ({
  page,
}) => {
  await signIn(page);

  // 1. Em /adicionar, busca "Duna" e escolhe a Obra + Edição recomendada:
  //    a busca textual é enxuta (sem árvore de Série) e resolve POST /api/series/detect sob demanda ao confirmar a Edição
  let detectCallsDuringSelection = 0;
  const onRequest = (req: { method: () => string; url: () => string }) => {
    if (req.method() === 'POST' && req.url().includes('/api/series/detect')) {
      detectCallsDuringSelection += 1;
    }
  };
  page.on('request', onRequest);

  await page.goto('/adicionar');
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('Duna');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('heading', { name: 'Duna' })).toBeVisible();
  await page.getByRole('button', { name: 'Escolher' }).first().click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  expect(detectCallsDuringSelection).toBe(0);
  await page.getByRole('region', { name: 'Edição escolhida' }).getByRole('button', { name: /Continuar/ }).click();

  await expect(page.getByLabel('Nome da Série')).toHaveValue('Crônicas de Duna');
  await expect(page.getByLabel('Volume')).toHaveValue('1');
  await expect(page.getByText('Sugerido', { exact: true })).toBeVisible();
  expect(detectCallsDuringSelection).toBe(1);
  page.off('request', onRequest);

  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  // Cabeçalho da Ficha do Livro exibe link direto para a Série
  const seriesHeaderLink = page.getByRole('link', { name: /Crônicas de Duna · Vol\. 1/ });
  await expect(seriesHeaderLink).toBeVisible();

  // 2. Em /biblioteca, busca instantânea encontra o Livro pelo nome da Série,
  //    e volumes conhecidos fora da Biblioteca NUNCA aparecem em Todos, Acervo ou Lista de desejos
  await page.goto('/biblioteca');
  await expect(page.getByText('Messias de Duna')).toHaveCount(0);
  await expect(page.getByText('Prelúdio de Arrakis')).toHaveCount(0);

  await page.getByRole('tab', { name: /Acervo/ }).click();
  await expect(page.getByText('Messias de Duna')).toHaveCount(0);

  await page.getByRole('tab', { name: /Lista de desejos/ }).click();
  await expect(page.getByText('Messias de Duna')).toHaveCount(0);

  await page.getByRole('tab', { name: /Todos/ }).click();
  await page.getByLabel('Buscar na Biblioteca').fill('cronicas de duna');
  await expect(page.getByRole('link', { name: /Duna/ })).toBeVisible();

  // Recorte Séries lista a Série ativa e navega para /biblioteca/series/:id
  await page.getByRole('tab', { name: /Séries/ }).click();
  await page.getByRole('link', { name: /Crônicas de Duna/ }).click();
  await expect(page).toHaveURL(/\/biblioteca\/series\/[0-9a-f-]+$/);

  // 3. Verifica separação em seções: Série principal (inteiros >= 1) e Extras e derivados (decimais e Sem nº)
  const mainHeadings = page.locator('ol[aria-label="Série principal"] li h3');
  await expect(mainHeadings).toHaveText(['Duna', 'Messias de Duna']);

  const extraHeadings = page.locator('ol[aria-label="Extras e derivados"] li h3');
  await expect(extraHeadings).toHaveText([
    'Prelúdio de Arrakis',
    'Contos do Deserto',
    'Apêndice de Arrakis',
  ]);

  // 4. Adiciona volume faltante "Messias de Duna" à Lista de desejos diretamente da Série
  const messiasCard = page.getByRole('article', {
    name: 'Volume fora da Biblioteca: Messias de Duna',
  });
  await messiasCard.getByRole('button', { name: '+ Lista de desejos' }).click();
  await expect(
    page.getByText('"Messias de Duna" adicionado à Lista de desejos.'),
  ).toBeVisible();
  await expect(messiasCard).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Messias de Duna/ })).toBeVisible();

  // 5. Dispensa referência incorreta "Apêndice de Arrakis"
  const apendiceCard = page.getByRole('article', {
    name: 'Volume fora da Biblioteca: Apêndice de Arrakis',
  });
  await apendiceCard.getByRole('button', { name: 'Dispensar' }).click();
  await expect(page.getByText('"Apêndice de Arrakis" dispensado desta Série.')).toBeVisible();
  await expect(apendiceCard).toHaveCount(0);

  // 6. Clica "+ Adicionar" em "Prelúdio de Arrakis" (vol 0,5) e confirma em /adicionar
  const preludioCard = page.getByRole('article', {
    name: 'Volume fora da Biblioteca: Prelúdio de Arrakis',
  });
  await preludioCard.getByRole('button', { name: '+ Adicionar' }).click();
  await expect(page).toHaveURL(/\/adicionar/);
  await expect(page.getByLabel(/^Título/)).toHaveValue('Prelúdio de Arrakis');
  await expect(page.getByLabel('Nome da Série')).toHaveValue('Crônicas de Duna');
  await expect(page.getByLabel('Volume')).toHaveValue('0,5');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  // 7. Cadastra outro Livro em Série diferente ("Saga Duna") e funde ao renomear para "Crônicas de Duna"
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Filhos de Duna');
  await page.getByLabel('Autor', { exact: true }).fill('Frank Herbert');
  await page.getByLabel('Nome da Série').fill('Saga Duna');
  await page.getByLabel('Volume').fill('3');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  await page.getByRole('link', { name: /Saga Duna · Vol\. 3/ }).click();
  await expect(page).toHaveURL(/\/biblioteca\/series\/[0-9a-f-]+$/);
  await page.getByRole('button', { name: 'Mais opções da Série' }).click();
  await page.getByRole('menuitem', { name: 'Renomear Série' }).click();

  const renameDialog = page.getByRole('dialog', { name: 'Renomear Série' });
  await renameDialog.getByLabel('Nome da Série').fill('Crônicas de Duna');
  await renameDialog.getByRole('button', { name: 'Salvar nome' }).click();

  await expect(page.getByText('Séries unificadas em "Crônicas de Duna".')).toBeVisible();
  await expect(page.getByRole('link', { name: /Filhos de Duna/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Duna/ }).first()).toBeVisible();

  // 8. "Identificar série" na Ficha do Livro + exclusão do último Livro remove Série órfã
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('A Casa no Mar Cerúleo');
  await page.getByLabel('Autor', { exact: true }).fill('TJ Klune');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Identificar Série' }).click();

  const identifyDialog = page.getByRole('dialog', { name: 'Série identificada' });
  await expect(identifyDialog).toBeVisible();
  await expect(identifyDialog.getByLabel('Série')).toHaveValue('Mar Cerúleo');
  await identifyDialog.getByRole('button', { name: 'Vincular Série' }).click();
  await expect(page.getByRole('link', { name: /Mar Cerúleo · Vol\. 1/ })).toBeVisible();

  // Excluir o único Livro de "Mar Cerúleo" remove a Série órfã automaticamente
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Livro' }).click();
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page).toHaveURL(/\/biblioteca/);

  await page.getByRole('tab', { name: /Séries/ }).click();
  await expect(page.getByRole('link', { name: /Crônicas de Duna/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Mar Cerúleo/ })).toHaveCount(0);
});

test('atualização de volumes conhecidos via Hardcover e banner discreto de aviso em falha/429 da Hardcover', async ({
  page,
}) => {
  await signIn(page);

  // 1. Cadastra manualmente "A Casa no Mar Cerúleo" já vinculado a uma Série sem volumes conhecidos
  //    e usa "Atualizar volumes conhecidos" para buscar na Hardcover
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('A Casa no Mar Cerúleo');
  await page.getByLabel('Autor', { exact: true }).fill('TJ Klune');
  await page.getByLabel('Nome da Série').fill('Mar Cerúleo');
  await page.getByLabel('Volume').fill('1');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  await page.getByRole('link', { name: /Mar Cerúleo · Vol\. 1/ }).click();
  await expect(page).toHaveURL(/\/biblioteca\/series\/[0-9a-f-]+$/);

  await page.getByRole('button', { name: 'Mais opções da Série' }).click();
  await page.getByRole('menuitem', { name: 'Atualizar volumes conhecidos' }).click();
  await expect(page.getByText(/Volumes conhecidos atualizados/)).toBeVisible();
  await expect(
    page.getByRole('article', {
      name: 'Volume fora da Biblioteca: Em Algum Lugar Além do Mar',
    }),
  ).toBeVisible();

  // 2. Quando a Hardcover retorna 429, "Identificar série" e "Atualizar volumes conhecidos"
  //    exibem banner discreto não bloqueante (role="status") sem erro fatal
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Livro serie-rate-limit');
  await page.getByLabel('Autor', { exact: true }).fill('Autora Teste');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Identificar Série' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Hardcover/ })).toBeVisible();

  // Vincula manualmente a uma Série e aciona "Atualizar volumes conhecidos" com 429
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Outro serie-rate-limit');
  await page.getByLabel('Autor', { exact: true }).fill('Autora Teste');
  await page.getByLabel('Nome da Série').fill('Série Limite');
  await page.getByLabel('Volume').fill('1');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  await page.getByRole('link', { name: /Série Limite · Vol\. 1/ }).click();
  await expect(page).toHaveURL(/\/biblioteca\/series\/[0-9a-f-]+$/);
  await page.getByRole('button', { name: 'Mais opções da Série' }).click();
  await page.getByRole('menuitem', { name: 'Atualizar volumes conhecidos' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Hardcover/ })).toBeVisible();
});

test('detecção sob demanda de Série ao confirmar Edição permite limpar ou ajustar posição antes de salvar', async ({
  page,
}) => {
  await signIn(page);

  let detectCalls = 0;
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/api/series/detect')) {
      detectCalls += 1;
    }
  });

  // 1. Seleciona Obra e Edição -> detecção de Série roda sob demanda e permite limpar antes de salvar
  await page.goto('/adicionar');
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('Duna');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('heading', { name: 'Duna' })).toBeVisible();
  await page.getByRole('button', { name: 'Escolher' }).first().click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await page.getByRole('region', { name: 'Edição escolhida' }).getByRole('button', { name: /Continuar/ }).click();

  await expect(page.getByLabel('Nome da Série')).toHaveValue('Crônicas de Duna');
  await expect(page.getByLabel('Volume')).toHaveValue('1');
  await page.getByLabel('Nome da Série').fill('');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('link', { name: /Crônicas de Duna/ })).toHaveCount(0);

  // 2. Seleciona Obra e Edição novamente, ajusta o volume de 1 para 1,5 e salva preservando volumes conhecidos
  await page.goto('/adicionar');
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('Duna');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('heading', { name: 'Duna' })).toBeVisible();
  await page.getByRole('button', { name: 'Escolher mesmo assim' }).click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await page.getByRole('region', { name: 'Edição escolhida' }).getByRole('button', { name: /Continuar/ }).click();

  await expect(page.getByLabel('Nome da Série')).toHaveValue('Crônicas de Duna');
  await page.getByLabel('Volume').fill('1,5');
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  const seriesLink = page.getByRole('link', { name: /Crônicas de Duna · Vol\. 1,5/ });
  await expect(seriesLink).toBeVisible();
  await seriesLink.click();
  await expect(page).toHaveURL(/\/biblioteca\/series\/[0-9a-f-]+$/);
  await expect(
    page.getByRole('article', { name: 'Volume fora da Biblioteca: Messias de Duna' }),
  ).toBeVisible();

  expect(detectCalls).toBe(2);
});
