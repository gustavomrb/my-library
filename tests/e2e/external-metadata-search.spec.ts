import { expect, test, type Page } from '@playwright/test';

const API_ORIGIN = process.env.E2E_API_ORIGIN ?? 'http://127.0.0.1:4101';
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

test('busca externa em /adicionar (PT-BR e Todos os idiomas, cascata BrasilAPI/Open Library, selo Já na Biblioteca, confirmação enxuta, fallback manual e Escolher edição na Ficha do Livro)', async ({
  page,
}) => {
  await signIn(page);

  // 1. Em /adicionar com posse contextual (Lista de desejos), busca prioriza português por padrão e alterna para "Todos os idiomas"
  await page.goto('/adicionar?posse=lista_de_desejos');
  const langGroup = page.getByRole('group', { name: 'Idioma da busca' });
  await expect(langGroup.getByRole('button', { name: 'Português', pressed: true })).toBeVisible();
  await expect(
    langGroup.getByRole('button', { name: 'Todos os idiomas', pressed: false }),
  ).toBeVisible();

  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('Duna');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  const resultsList = page.getByRole('list', { name: 'Resultados da busca externa' });
  await expect(resultsList.getByRole('heading', { name: 'Duna', exact: true })).toBeVisible();
  await expect(resultsList).toContainText('656 Edições');
  await expect(resultsList).toContainText('Ficção científica');
  await expect(resultsList).toContainText('Clássico');
  await expect(resultsList).toContainText('4,7');

  // 2. Seleciona Obra "Duna" -> abre etapa dedicada "Escolher Edição" com Recomendada pré-selecionada
  let editionFetchCount = 0;
  page.on('request', (req) => {
    if (req.url().includes('/api/books/works/hardcover/hc-work-duna/editions')) {
      editionFetchCount += 1;
    }
  });

  const dunaItem = resultsList.locator('li').filter({ hasText: 'Frank Herbert' }).first();
  await dunaItem.getByRole('button', { name: 'Escolher', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  const workSummary = page.getByRole('region', { name: 'Resumo da Obra' });
  await expect(workSummary).toContainText('Duna');
  await expect(workSummary).toContainText('Frank Herbert');
  await expect(workSummary).toContainText('4,7');

  const editionsGroup = page.getByRole('radiogroup', { name: 'Edições disponíveis' });
  // Recomendada (Aleph PT-BR Capa dura) já vem pré-selecionada; edição vazia é ocultada
  await expect(editionsGroup.getByRole('radio', { checked: true })).toContainText('Aleph');
  await expect(editionsGroup).toContainText('Recomendada');
  await expect(editionsGroup).toContainText('Português (BR)');
  await expect(editionsGroup).toContainText('Português (PT)');
  await expect(editionsGroup).toContainText('8h 30min');
  await expect(editionsGroup).not.toContainText('Duna (Incompleta)');
  await expect(editionsGroup).not.toContainText('Dune (English Edition)');

  // Alterna para "Todos os idiomas" instantaneamente no cliente sem novas requisições de rede
  const countBeforeToggle = editionFetchCount;
  const editionsLangGroup = workSummary.getByRole('group', { name: 'Idioma das Edições' });
  await editionsLangGroup.getByRole('button', { name: 'Todos os idiomas' }).click();
  await expect(editionsGroup).toContainText('Dune (English Edition)');
  expect(editionFetchCount).toBe(countBeforeToggle);

  // Seleciona o Audiobook, avança para Confirmar Livro, confere pré-seleção de Formato e idioma normalizado "Português"
  await editionsLangGroup.getByRole('button', { name: 'Português' }).click();
  await editionsGroup.getByRole('radio').filter({ hasText: 'Tocalivros' }).click();
  await expect(page.getByRole('region', { name: 'Edição escolhida' })).toContainText(
    'Duna (Audiolivro)',
  );
  await page.getByRole('region', { name: 'Edição escolhida' }).getByRole('button', {
    name: /Continuar/,
  }).click();

  await expect(page.getByRole('heading', { name: 'Confirmar Livro' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Audiobook', exact: true, pressed: true }),
  ).toBeVisible();

  // Edita título e volta para Escolher Edição -> exibe aviso de descarte; descarta e preserva Edições/filtro
  await page.getByLabel(/^Título/).fill('Duna Editado');
  await page.getByRole('button', { name: 'Voltar para Edições' }).click();
  await expect(page.getByRole('alert')).toContainText('Descartar');
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();

  // Volta para busca -> preserva consulta e lista de Obras
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await expect(page.getByLabel('Buscar por título, Autor ou ISBN')).toHaveValue('Duna');
  await expect(resultsList.getByRole('heading', { name: 'Duna', exact: true })).toBeVisible();

  // Avança novamente para a Edição recomendada (Aleph) -> usa cache sem nova requisição HTTP
  const countBeforeReopen = editionFetchCount;
  await dunaItem.getByRole('button', { name: 'Escolher', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  expect(editionFetchCount).toBe(countBeforeReopen);

  await editionsGroup.getByRole('radio').filter({ hasText: 'Aleph' }).click();
  await page.getByRole('region', { name: 'Edição escolhida' }).getByRole('button', {
    name: /Continuar/,
  }).click();

  await expect(page.getByRole('heading', { name: 'Confirmar Livro' })).toBeVisible();
  await expect(page.getByLabel(/^Título/)).toHaveValue('Duna');
  await expect(page.getByLabel('Autor', { exact: true })).toHaveValue('Frank Herbert');
  await expect(
    page.getByRole('button', { name: 'Lista de desejos', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Não iniciado', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Físico', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Ficção científica', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Clássico', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(page.getByText(/Média externa: 4,7/)).toBeVisible();

  // Confirma que "Mais detalhes" inicia recolhido e pode ser expandido
  const moreDetailsBtn = page.getByRole('button', { name: /Mais detalhes/i });
  await expect(moreDetailsBtn).toHaveAttribute('aria-expanded', 'false');
  await moreDetailsBtn.click();
  await expect(page.getByLabel('ISBN')).toHaveValue('9788576573135');
  await expect(page.getByLabel('Total de páginas')).toHaveValue('680');
  await expect(page.getByLabel('Idioma')).toHaveValue('Português');

  // Marca formato E-book (editável!) e salva
  await page.getByRole('button', { name: 'E-book', exact: true }).click();
  await page.getByRole('button', { name: 'Salvar Livro' }).click();

  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Duna' })).toBeVisible();
  await expect(page.getByLabel('Situação de posse')).toHaveValue('lista_de_desejos');
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('nao_iniciado');
  await expect(page.getByLabel('Média externa')).toContainText('4,7');
  await expect(page.getByLabel('Média externa')).toContainText('Hardcover');
  await expect(page.getByRole('img', { name: 'Capa de Duna' })).toBeVisible();

  // 3. Retorna a /adicionar, busca "Duna" novamente e confirma selo claro "Já na Biblioteca"
  await page.goto('/adicionar');
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('Duna');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  await expect(resultsList.getByText('Já na Biblioteca')).toBeVisible();
  await expect(resultsList.getByRole('link', { name: 'Abrir na Biblioteca' })).toBeVisible();

  // 4. ISBN brasileiro digitado (sem merge): abre diretamente Escolher Edição com BrasilAPI (fallback) e atalho destacado
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('9788535914849');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Resumo da Obra' })).toContainText('Vidas Secas');
  await expect(page.getByRole('region', { name: 'Resumo da Obra' })).toContainText(
    'Graciliano Ramos',
  );
  await expect(page.getByRole('radiogroup', { name: 'Edições disponíveis' })).toContainText(
    'Corresponde ao ISBN',
  );
  await expect(
    page.getByRole('button', { name: 'Buscar esta Obra por título e Autor' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Voltar para busca' }).click();

  // 4b. ISBN digitado (Hardcover multi-edição): Corresponde ao ISBN em 1º, Recomendada em 2º, Manter ISBN informado, alternância automática para Todos os idiomas em ISBN estrangeiro e atalho preservando estado
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('9786555550001');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  const isbnRadios = page.getByRole('radiogroup', { name: 'Edições disponíveis' }).getByRole('radio');
  await expect(isbnRadios.nth(0)).toContainText('Corresponde ao ISBN');
  await expect(isbnRadios.nth(0)).toContainText('Tocalivros');
  await expect(isbnRadios.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(isbnRadios.nth(1)).toContainText('Recomendada');
  await expect(isbnRadios.nth(1)).toContainText('Aleph');

  const keepIsbnCheckbox = page.getByRole('checkbox', {
    name: /Manter o ISBN informado \(9786555550001\)/,
  });
  await expect(keepIsbnCheckbox).toBeChecked();

  // Troca para Aleph mantendo ISBN informado -> "(informado preservado)"
  await isbnRadios.nth(1).click();
  await expect(page.getByRole('region', { name: 'Edição escolhida' })).toContainText(
    'ISBN 9786555550001 (informado preservado)',
  );

  // Desmarca Manter ISBN informado -> adota o ISBN da nova Edição
  await keepIsbnCheckbox.uncheck();
  await expect(page.getByRole('region', { name: 'Edição escolhida' })).toContainText(
    'ISBN 9788576573135',
  );
  await expect(page.getByRole('region', { name: 'Edição escolhida' })).not.toContainText(
    'informado preservado',
  );

  // ISBN estrangeiro alterna automaticamente para Todos os idiomas
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('9780441172719');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Resumo da Obra' })
      .getByRole('group', { name: 'Idioma das Edições' })
      .getByRole('button', { name: 'Todos os idiomas', pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('radiogroup', { name: 'Edições disponíveis' }).getByRole('radio').nth(0),
  ).toContainText('Dune (English Edition)');

  // Cadastro isolado -> atalho "Buscar esta Obra por título e Autor" preserva estado de Manter o ISBN informado
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('9788576579999');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: /Manter o ISBN informado \(9788576579999\)/ }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Buscar esta Obra por título e Autor' }).click();
  await expect(resultsList.getByRole('heading', { name: 'Duna', exact: true })).toBeVisible();
  await resultsList
    .locator('li')
    .filter({ hasText: 'Frank Herbert' })
    .first()
    .getByRole('button', { name: /Escolher/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: /Manter o ISBN informado \(9788576579999\)/ }),
  ).toBeChecked();
  await expect(page.getByRole('region', { name: 'Edição escolhida' })).toContainText(
    'ISBN 9788576579999 (informado preservado)',
  );
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await page.getByRole('button', { name: 'Descartar vínculo' }).click();

  // 5. Fallback Open Library na busca textual quando Hardcover sofre 429 e Google Books falha, exibindo banner discreto
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('mar ceruleo');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  await expect(page.getByRole('status')).toContainText('Hardcover');
  await expect(
    resultsList.getByRole('heading', { name: 'A Casa no Mar Cerúleo' }),
  ).toBeVisible();
  await expect(resultsList).toContainText('Fantasia');
  await expect(resultsList).toContainText('Romance');
  await expect(resultsList).toContainText('4,6');

  // 6. Fallback "Cadastrar manualmente" quando não há resultados (termo textual e ISBN) e quando os provedores falham
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('Livro Sem Registro');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nenhum resultado encontrado' })).toBeVisible();
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).last().click();
  await expect(page.getByLabel(/^Título/)).toHaveValue('Livro Sem Registro');

  // Volta para busca e testa fallback com falha nos provedores (502)
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('erro-provedores');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('cadastrar manualmente');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).last().click();
  await expect(page.getByLabel(/^Título/)).toHaveValue('erro-provedores');

  // Volta para busca e testa fallback com ISBN não encontrado -> exibe "Buscar por título ou Autor" e pré-preenche campo ISBN
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('9788599999999');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nenhum resultado encontrado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buscar por título ou Autor' })).toBeVisible();
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).last().click();
  await expect(page.getByLabel('ISBN')).toHaveValue('9788599999999');

  // 7. Cadastra "Quarto de Despejo" manualmente (sem capa/sinopse/páginas/Gêneros), registra dados pessoais e Formato, e usa "Escolher edição"
  await page.getByLabel('ISBN').fill('');
  await page.getByLabel(/^Título/).fill('Quarto de Despejo');
  await page.getByLabel('Autor', { exact: true }).fill('Carolina Maria de Jesus');
  await page.getByRole('button', { name: 'E-book', exact: true }).click();
  await page.getByLabel('Novo Gênero personalizado').fill('Diário Pessoal');
  await page.getByRole('button', { name: 'Adicionar Gênero' }).click();
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);

  // Registra dados pessoais: Lendo, 50%, Favorito, 5,0 estrelas e impressão geral
  await page.getByLabel('Estado de leitura').selectOption('lendo');
  await page.getByRole('button', { name: /Progresso/ }).click();
  const progressDialog = page.getByRole('dialog', { name: 'Atualizar Progresso de leitura' });
  await progressDialog.getByLabel('Percentual concluído (%)').fill('50');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(progressDialog).toBeHidden();

  const headerRegion = page.getByRole('region', { name: 'Cabeçalho do Livro' });
  await headerRegion.getByRole('button', { name: 'Favorito', exact: true }).click();
  await expect(
    headerRegion.getByRole('button', { name: 'Favorito', exact: true, pressed: true }),
  ).toBeVisible();

  const evalSection = page.getByRole('region', { name: 'Sua Avaliação' });
  await evalSection.getByRole('button', { name: '5,0 estrelas' }).click();
  await evalSection
    .getByLabel('Impressão geral (100% privada)')
    .fill('Caderno inesquecível e necessário.');
  await expect(evalSection.getByRole('button', { name: 'Salvar impressão' })).toBeVisible();
  await evalSection.getByRole('button', { name: 'Salvar impressão' }).click();
  await expect(
    page.getByTestId('floating-toast').filter({ hasText: /Avaliação atualizada|Impressão geral salva/ }),
  ).toBeVisible();

  // Abre menu '...' -> "Escolher edição" e aplica metadados externos + capa
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Escolher edição' }).click();

  const chooseEditionDialog = page.getByRole('dialog', { name: 'Escolher edição' });
  await expect(chooseEditionDialog).toBeVisible();
  await expect(chooseEditionDialog.getByRole('status')).toContainText('Hardcover');
  const matchesList = chooseEditionDialog.getByRole('list', { name: 'Correspondências externas' });
  await expect(matchesList.getByRole('heading', { name: 'Quarto de Despejo' })).toBeVisible();
  await matchesList.getByRole('button', { name: 'Escolher' }).click();

  // Etapa Escolher Edição -> Continuar
  await expect(chooseEditionDialog.getByRole('region', { name: 'Edição escolhida' })).toBeVisible();
  await chooseEditionDialog
    .getByRole('region', { name: 'Edição escolhida' })
    .getByRole('button', { name: /Continuar/ })
    .click();

  await expect(chooseEditionDialog).toContainText('Seus dados pessoais');
  await expect(chooseEditionDialog).toContainText('Formato');
  await expect(chooseEditionDialog).toContainText('Total de páginas (200)');
  await expect(chooseEditionDialog).toContainText('Biografia e Memórias');
  await expect(chooseEditionDialog).toContainText('Média externa (4,8');
  await expect(chooseEditionDialog).toContainText('Google Books');
  await expect(chooseEditionDialog.getByRole('checkbox', { name: /^Editora/ })).toBeChecked();
  await expect(chooseEditionDialog.getByRole('checkbox', { name: /^Ano de publicação/ })).toBeChecked();
  await expect(chooseEditionDialog.getByRole('checkbox', { name: /^Idioma/ })).toBeChecked();
  await expect(chooseEditionDialog.getByRole('checkbox', { name: /^ISBN/ })).toBeChecked();
  await expect(chooseEditionDialog.getByRole('checkbox', { name: /^Título/ })).toHaveCount(0);
  await chooseEditionDialog.getByRole('button', { name: 'Aplicar dados' }).click();
  await expect(chooseEditionDialog).toBeHidden();

  // Confirma que metadados e capa foram aplicados E todos os dados pessoais + Formato permaneceram intactos
  await expect(
    page.getByTestId('floating-toast').filter({ hasText: 'Dados externos aplicados ao Livro.' }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: 'Capa de Quarto de Despejo' })).toBeVisible();
  await expect(page.getByText('Página 100 de 200 (50%)')).toBeVisible();
  await expect(
    page.getByText('O diário real do cotidiano na favela do Canindé'),
  ).toBeVisible();
  await expect(page.getByText('Diário Pessoal')).toBeVisible();
  await expect(page.getByText('Biografia e Memórias')).toBeVisible();
  await expect(page.getByText('História')).toBeVisible();
  await expect(page.getByText('Ática')).toBeVisible();
  await expect(page.getByText('9788508171279')).toBeVisible();
  await expect(page.getByLabel('Média externa')).toContainText('4,8');
  await expect(page.getByLabel('Média externa')).toContainText('Google Books');
  await page.getByRole('tab', { name: 'Detalhes' }).click();
  await expect(page.getByRole('button', { name: 'E-book', exact: true, pressed: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Resumo' }).click();

  // Recarrega para confirmar persistência e preservação dos dados pessoais e Formato
  await page.reload();
  await expect(page.getByLabel('Média externa')).toContainText('Google Books');
  await expect(page.getByLabel('Situação de posse')).toHaveValue('no_acervo');
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('lendo');
  await expect(page.getByText('Página 100 de 200 (50%)')).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Cabeçalho do Livro' })
      .getByRole('button', { name: 'Favorito', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sua Avaliação' })).toContainText('5,0 / 5,0');
  await expect(
    page
      .getByRole('region', { name: 'Sua Avaliação' })
      .getByLabel('Impressão geral (100% privada)'),
  ).toHaveValue('Caderno inesquecível e necessário.');
  await expect(page.getByRole('img', { name: 'Capa de Quarto de Despejo' })).toBeVisible();
  await page.getByRole('tab', { name: 'Detalhes' }).click();
  await expect(page.getByRole('button', { name: 'E-book', exact: true, pressed: true })).toBeVisible();
});

test('degradação graciosa do seletor de Edições: 429/rede/offline com Tentar novamente, 0 edições, todas vazias, 1 edição sem toggle, fallback título-apenas e busca vazia', async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto('/adicionar');

  const searchInput = page.getByLabel('Buscar por título, Autor ou ISBN');
  const searchButton = page.getByRole('button', { name: 'Buscar', exact: true });
  const resultsList = page.getByRole('list', { name: 'Resultados da busca externa' });
  const editionsGroup = page.getByRole('radiogroup', { name: 'Edições disponíveis' });
  const workSummary = page.getByRole('region', { name: 'Resumo da Obra' });

  // 1. Modo degradado por rate-limit (429) com recuperação ao clicar em "Tentar novamente"
  let attempts429 = 0;
  await page.route('**/api/books/works/hardcover/hc-work-duna/editions*', async (route) => {
    attempts429 += 1;
    if (attempts429 === 1) {
      await route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Rate limit exceeded' }),
      });
      return;
    }
    await route.continue();
  });

  await searchInput.fill('Duna');
  await searchButton.click();
  await resultsList.getByRole('button', { name: 'Escolher', exact: true }).first().click();

  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(/limite de consultas/i);
  await expect(editionsGroup.getByRole('radio')).toHaveCount(1);
  await expect(editionsGroup).toContainText('Aleph');

  const retryButton = page.getByRole('button', { name: 'Tentar novamente' });
  await expect(retryButton).toBeVisible();
  await retryButton.click();

  await expect(editionsGroup).toContainText('Tocalivros');
  await expect(retryButton).toBeHidden();
  await page.unroute('**/api/books/works/hardcover/hc-work-duna/editions*');

  // 2. Modo degradado por erro de rede com mensagem distinta e botão "Tentar novamente"
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await page.route('**/api/books/works/hardcover/hc-work-edicoes-vazias/editions*', async (route) => {
    await route.abort('failed');
  });

  await searchInput.fill('edicoes-vazias');
  await searchButton.click();
  await resultsList.getByRole('button', { name: 'Escolher', exact: true }).first().click();

  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText(/erro de rede/i);
  await expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();

  // Remove erro de rede -> "Tentar novamente" carrega as 2 edições vazias com aviso de dados incompletos e capa tipográfica
  await page.unroute('**/api/books/works/hardcover/hc-work-edicoes-vazias/editions*');
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(editionsGroup.getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('status')).toContainText(/dados incompletos/i);
  await expect(workSummary.getByRole('group', { name: 'Idioma das Edições' })).toBeHidden();

  // 3. Modo offline ao abrir Edições de uma Obra já em memória
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await searchInput.fill('obra-sem-edicoes');
  await searchButton.click();
  await expect(resultsList.getByRole('heading', { name: 'Obra Sem Edições' })).toBeVisible();

  await context.setOffline(true);
  await resultsList.getByRole('button', { name: 'Escolher', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  const offlineBanner = page.getByRole('status').filter({ hasText: /sem conexão/i });
  await expect(offlineBanner).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();

  // Reconecta e tenta novamente -> sintetiza 1 edição de contingência com apenas 1 aviso discreto e sem toggle de idioma
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Tentar novamente' }).click();
  await expect(editionsGroup.getByRole('radio')).toHaveCount(1);
  await expect(workSummary).toContainText('Autor não informado');
  await expect(workSummary.getByRole('group', { name: 'Idioma das Edições' })).toBeHidden();
  await expect(page.getByRole('status')).toHaveCount(1);
  await expect(page.getByRole('status')).toContainText(/não possui Edições detalhadas/i);

  // 4. Obra com apenas 1 edição em inglês (0 PT) oculta o toggle de idioma
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  const langGroup = page.getByRole('group', { name: 'Idioma da busca' });
  await langGroup.getByRole('button', { name: 'Todos os idiomas' }).click();
  await searchInput.fill('edicao-unica');
  await searchButton.click();
  await resultsList.getByRole('button', { name: 'Escolher', exact: true }).first().click();

  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(editionsGroup.getByRole('radio')).toHaveCount(1);
  await expect(workSummary.getByRole('group', { name: 'Idioma das Edições' })).toBeHidden();

  // 5. Fallback textual Open Library (1 Obra = 1 Edição) com apenas title -> NÃO chama endpoint de edições
  let fallbackEditionEndpointCalled = false;
  page.on('request', (req) => {
    if (req.url().includes('/api/books/works/open_library')) {
      fallbackEditionEndpointCalled = true;
    }
  });

  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await searchInput.fill('titulo-apenas');
  await searchButton.click();

  await expect(resultsList.getByRole('heading', { name: 'Registro Apenas Título' })).toBeVisible();
  await expect(resultsList).toContainText('Autor não informado');
  await resultsList.getByRole('button', { name: 'Escolher', exact: true }).first().click();

  await expect(page.getByRole('heading', { name: 'Escolher Edição' })).toBeVisible();
  await expect(workSummary).toContainText('Autor não informado');
  await expect(workSummary.getByRole('group', { name: 'Idioma das Edições' })).toBeHidden();
  await expect(editionsGroup.getByRole('radio')).toHaveCount(1);
  expect(fallbackEditionEndpointCalled).toBe(false);

  // 6. Busca textual vazia em Português oferece "Tentar em Todos os idiomas" e "Cadastrar manualmente"
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await langGroup.getByRole('button', { name: 'Português' }).click();
  await searchInput.fill('consulta-totalmente-inexistente');
  await searchButton.click();

  await expect(page.getByRole('heading', { name: 'Nenhum resultado encontrado' })).toBeVisible();
  const tryAllBtn = page.getByRole('button', { name: 'Tentar em Todos os idiomas' });
  await expect(tryAllBtn).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cadastrar manualmente' }).last()).toBeVisible();

  await tryAllBtn.click();
  await expect(langGroup.getByRole('button', { name: 'Todos os idiomas', pressed: true })).toBeVisible();
  await expect(tryAllBtn).toBeHidden();
  await expect(page.getByRole('button', { name: 'Cadastrar manualmente' }).last()).toBeVisible();
});

test('Escolher edição em Livro existente com ISBN válido: abertura direta, Manter o ISBN atual, atalho de busca, voltar preservando estado, Título opt-in e checkboxes individuais com Atual → Novo', async ({
  page,
}) => {
  await signIn(page);

  const createRes = await page.request.post('/api/books', {
    data: {
      title: 'Duna (Meu Rascunho)',
      authors: ['Frank Herbert'],
      isbn: '9786555550001',
      publisher: 'Editora Antiga',
      publishedYear: 2010,
      language: null,
      ownershipStatus: 'no_acervo',
      readingStatus: 'lendo',
      progressPercent: 40,
      startedAt: '2026-01-10',
      formats: ['ebook'],
      isFavorite: true,
      ratingHalfStars: 9,
      impressionText: 'Leitura envolvente.',
      seriesName: 'Minha Série Manual',
      seriesVolume: 1,
    },
  });
  expect(createRes.ok()).toBe(true);
  const { book: createdBook } = (await createRes.json()) as { book: { id: string } };

  await page.goto(`/livros/${createdBook.id}`);
  await expect(page.getByRole('heading', { name: 'Duna (Meu Rascunho)' })).toBeVisible();

  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Escolher edição' }).click();

  const dialog = page.getByRole('dialog', { name: 'Escolher edição' });
  await expect(dialog).toBeVisible();

  // Abre diretamente em Escolher Edição (sem campo de busca)
  await expect(dialog.getByLabel('Buscar correspondência externa')).toHaveCount(0);
  const radios = dialog.getByRole('radiogroup', { name: 'Edições disponíveis' }).getByRole('radio');
  await expect(radios.nth(0)).toContainText('Corresponde ao ISBN');
  await expect(radios.nth(0)).toContainText('Tocalivros');
  await expect(radios.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(radios.nth(1)).toContainText('Recomendada');
  await expect(radios.nth(1)).toContainText('Aleph');

  const keepIsbnToggle = dialog.getByRole('checkbox', {
    name: /Manter o ISBN atual \(9786555550001\)/,
  });
  await expect(keepIsbnToggle).toBeChecked();
  const shortcutBtn = dialog.getByRole('button', { name: 'Buscar esta Obra por título e Autor' });
  await expect(shortcutBtn).toBeVisible();

  // Seleciona Aleph mantendo o ISBN atual -> nota "(informado preservado)" e ISBN omitido em Selecionar campos
  await radios.nth(1).click();
  await expect(dialog.getByRole('region', { name: 'Edição escolhida' })).toContainText(
    'ISBN 9786555550001 (informado preservado)',
  );
  await dialog
    .getByRole('region', { name: 'Edição escolhida' })
    .getByRole('button', { name: /Continuar/ })
    .click();

  const titleCheckbox = dialog.getByRole('checkbox', { name: /^Título/ });
  const publisherCheckbox = dialog.getByRole('checkbox', { name: /^Editora/ });
  const yearCheckbox = dialog.getByRole('checkbox', { name: /^Ano de publicação/ });
  const languageCheckbox = dialog.getByRole('checkbox', { name: /^Idioma/ });
  const isbnCheckbox = dialog.getByRole('checkbox', { name: /^ISBN/ });

  await expect(titleCheckbox).not.toBeChecked();
  await expect(dialog).toContainText('Duna (Meu Rascunho) → Duna');
  await expect(publisherCheckbox).not.toBeChecked();
  await expect(dialog).toContainText('Editora Antiga → Aleph');
  await expect(yearCheckbox).not.toBeChecked();
  await expect(dialog).toContainText('2010 → 2017');
  await expect(languageCheckbox).toBeChecked();
  await expect(isbnCheckbox).toHaveCount(0);
  await expect(dialog).toContainText('ISBN atual mantido (9786555550001)');

  // Volta para Edições -> preserva Obra, Edições carregadas, seleção e toggle Manter o ISBN atual
  await dialog.getByRole('button', { name: 'Voltar para Edições' }).click();
  await expect(radios.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(radios).toHaveCount(3);
  await expect(keepIsbnToggle).toBeChecked();

  // Desmarca Manter o ISBN atual -> ISBN aparece como checkbox desmarcado com Atual → Novo
  await keepIsbnToggle.uncheck();
  await dialog
    .getByRole('region', { name: 'Edição escolhida' })
    .getByRole('button', { name: /Continuar/ })
    .click();
  await expect(isbnCheckbox).not.toBeChecked();
  await expect(dialog).toContainText('9786555550001 → 9788576573135');

  // Volta novamente -> toggle permanece desmarcado
  await dialog.getByRole('button', { name: 'Voltar para Edições' }).click();
  await expect(keepIsbnToggle).not.toBeChecked();

  // Usa o atalho "Buscar esta Obra por título e Autor" e retorna preservando o estado do toggle
  await shortcutBtn.click();
  await expect(dialog.getByLabel('Buscar correspondência externa')).toHaveValue('Duna Frank Herbert');
  const matchesList = dialog.getByRole('list', { name: 'Correspondências externas' });
  await expect(matchesList.getByRole('heading', { name: 'Duna', exact: true })).toBeVisible();
  await matchesList
    .locator('li')
    .filter({ hasText: 'Frank Herbert' })
    .first()
    .getByRole('button', { name: 'Escolher' })
    .click();
  await expect(keepIsbnToggle).not.toBeChecked();

  // Seleciona Aleph, marca Título, Editora e ISBN (mantém Ano de publicação desmarcado) e aplica
  await dialog
    .getByRole('radiogroup', { name: 'Edições disponíveis' })
    .getByRole('radio')
    .filter({ hasText: 'Aleph' })
    .click();
  await dialog
    .getByRole('region', { name: 'Edição escolhida' })
    .getByRole('button', { name: /Continuar/ })
    .click();

  await titleCheckbox.check();
  await publisherCheckbox.check();
  await isbnCheckbox.check();
  await dialog.getByRole('button', { name: 'Aplicar dados' }).click();
  await expect(dialog).toBeHidden();

  await expect(
    page.getByTestId('floating-toast').filter({ hasText: 'Dados externos aplicados ao Livro.' }),
  ).toBeVisible();

  // Recarrega e confirma alterações aplicadas + preservação integral de dados pessoais, Formato, datas e Série
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Duna', exact: true })).toBeVisible();
  await expect(page.getByLabel('Situação de posse')).toHaveValue('no_acervo');
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('lendo');
  await expect(page.getByText('Página 272 de 680 (40%)')).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Cabeçalho do Livro' })
      .getByRole('button', { name: 'Favorito', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sua Avaliação' })).toContainText('4,5 / 5,0');
  await expect(
    page
      .getByRole('region', { name: 'Sua Avaliação' })
      .getByLabel('Impressão geral (100% privada)'),
  ).toHaveValue('Leitura envolvente.');
  await expect(page.getByText('Minha Série Manual')).toBeVisible();
  await expect(page.getByLabel('Data de início', { exact: true })).toHaveValue('10/01/2026');

  await page.getByRole('tab', { name: 'Detalhes' }).click();
  await expect(page.getByRole('button', { name: 'E-book', exact: true, pressed: true })).toBeVisible();
  await expect(page.getByLabel('Editora')).toHaveValue('Aleph');
  await expect(page.getByLabel('Ano de publicação')).toHaveValue('2010');
  await expect(page.getByLabel('Idioma')).toHaveValue('Português');
  await expect(page.getByLabel('ISBN')).toHaveValue('9788576573135');
});

test('Escolher edição em Livro existente com ISBN não encontrado: fallback para busca pré-preenchida e estado vazio sem cadastro manual', async ({
  page,
}) => {
  await signIn(page);

  const createRes = await page.request.post('/api/books', {
    data: {
      title: 'Livro Sem Match Externo',
      authors: ['Autor Inexistente'],
      isbn: '9788599999999',
      ownershipStatus: 'no_acervo',
      readingStatus: 'nao_iniciado',
    },
  });
  expect(createRes.ok()).toBe(true);
  const { book: createdBook } = (await createRes.json()) as { book: { id: string } };

  await page.goto(`/livros/${createdBook.id}`);
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Escolher edição' }).click();

  const dialog = page.getByRole('dialog', { name: 'Escolher edição' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Buscar correspondência externa')).toHaveValue(
    'Livro Sem Match Externo Autor Inexistente',
  );
  await expect(dialog).toContainText('Nenhuma correspondência encontrada');
  await expect(dialog.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Fechar' }).last()).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Cadastrar manualmente/i })).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Fechar' }).last().click();
  await expect(dialog).toBeHidden();
});
