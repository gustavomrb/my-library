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

test('busca externa em /adicionar (PT-BR e Todos os idiomas, cascata BrasilAPI/Open Library, selo Já na Biblioteca, confirmação enxuta, fallback manual e enriquecimento na Ficha do Livro)', async ({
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

  // 7. Cadastra "Quarto de Despejo" manualmente (sem capa/sinopse/páginas/Gêneros), registra dados pessoais e enriquece via "Buscar dados nas bases"
  await page.getByLabel('ISBN').fill('');
  await page.getByLabel(/^Título/).fill('Quarto de Despejo');
  await page.getByLabel('Autor', { exact: true }).fill('Carolina Maria de Jesus');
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

  // Abre menu '...' -> "Buscar dados nas bases" e aplica metadados externos + capa
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Buscar dados nas bases' }).click();

  const enrichDialog = page.getByRole('dialog', { name: 'Buscar dados nas bases' });
  await expect(enrichDialog).toBeVisible();
  await expect(enrichDialog.getByRole('status')).toContainText('Hardcover');
  const matchesList = enrichDialog.getByRole('list', { name: 'Correspondências externas' });
  await expect(matchesList.getByRole('heading', { name: 'Quarto de Despejo' })).toBeVisible();
  await matchesList.getByRole('button', { name: 'Selecionar' }).click();

  await expect(enrichDialog).toContainText('Seus dados pessoais');
  await expect(enrichDialog).toContainText('Total de páginas (200)');
  await expect(enrichDialog).toContainText('Biografia e Memórias');
  await expect(enrichDialog).toContainText('Média externa (4,8');
  await expect(enrichDialog).toContainText('Google Books');
  await enrichDialog.getByRole('button', { name: 'Aplicar dados' }).click();
  await expect(enrichDialog).toBeHidden();

  // Confirma que metadados e capa foram aplicados E todos os dados pessoais permaneceram intactos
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

  // Recarrega para confirmar persistência e preservação dos dados pessoais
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
});
