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

async function createBookViaUi(
  page: Page,
  options: { title: string; author: string; totalPages?: number },
) {
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill(options.title);
  await page.getByLabel('Autor', { exact: true }).fill(options.author);
  if (options.totalPages !== undefined) {
    await page.getByRole('button', { name: /Mais detalhes/i }).click();
    await page.getByLabel('Total de páginas').fill(String(options.totalPages));
  }
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('progresso sincronizado, atalho de 100%, avaliação/favorito e todas as transições de Estado de leitura', async ({
  page,
}) => {
  await signIn(page);

  // 1. Cria Livro COM total de páginas (250) em Não iniciado
  await createBookViaUi(page, {
    title: 'A Casa dos Espíritos',
    author: 'Isabel Allende',
    totalPages: 250,
  });

  // Em Não iniciado: Favorito, Progresso e Avaliação indisponíveis
  const headerRegion = page.getByRole('region', { name: 'Cabeçalho do Livro' });
  const headerFav = headerRegion.getByRole('button', { name: 'Favorito', exact: true });
  await expect(headerFav).toBeDisabled();
  await expect(page.getByRole('button', { name: /Progresso/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Avaliar' })).toBeDisabled();
  await expect(
    page.getByText('A Avaliação e o Favorito ficam disponíveis assim que você iniciar a leitura'),
  ).toBeVisible();

  // 2. Transição Não iniciado -> Lendo: sugere Data de início = hoje em formato BR (editável e removível)
  await page.getByLabel('Estado de leitura').selectOption('lendo');
  const startDateInput = page.getByLabel('Data de início', { exact: true });
  await expect(startDateInput).toHaveValue(/^\d{2}\/\d{2}\/\d{4}$/);

  // Data removível, editável via digitação BR e via calendário customizado
  await page.getByRole('button', { name: 'Limpar data de início' }).click();
  await expect(startDateInput).toHaveValue('');
  await startDateInput.fill('10/01/2026');
  await expect(startDateInput).toHaveValue('10/01/2026');

  // Abre o calendário customizado, navega e seleciona um dia em pt-BR, depois volta para 10/01/2026
  await page.getByRole('button', { name: 'Abrir calendário de data de início' }).click();
  const startCalendar = page.getByRole('dialog', { name: 'Calendário de data de início' });
  await expect(startCalendar).toBeVisible();
  await startCalendar.getByRole('button', { name: '15 de janeiro de 2026' }).click();
  await expect(startCalendar).toBeHidden();
  await expect(startDateInput).toHaveValue('15/01/2026');
  await startDateInput.fill('10/01/2026');
  await expect(startDateInput).toHaveValue('10/01/2026');

  // Favorito independente de estrelas funciona em Lendo
  await expect(headerFav).toBeEnabled();
  await headerFav.click();
  await expect(headerFav).toHaveAttribute('aria-pressed', 'true');

  // 3. Atualiza Progresso de leitura por página (125/250 = 50%) e por percentual (75% = p. 188)
  await page.getByRole('button', { name: /Progresso/ }).click();
  const progressDialog = page.getByRole('dialog', { name: 'Atualizar Progresso de leitura' });
  await expect(progressDialog).toBeVisible();

  await progressDialog.getByLabel('Página atual').fill('125');
  await expect(progressDialog).toContainText('50%');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(progressDialog).toBeHidden();
  await expect(page.getByText('Página 125 de 250 (50%)')).toBeVisible();

  // Reabre e atualiza por percentual direto (75% -> página 188)
  await page.getByRole('button', { name: /50% · Progresso/ }).click();
  await progressDialog.getByRole('button', { name: 'Percentual (%)' }).click();
  await progressDialog.getByLabel('Percentual concluído (%)').fill('75');
  await expect(progressDialog).toContainText('página 188');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(page.getByText('Página 188 de 250 (75%)')).toBeVisible();

  // Atingir 100% em Lendo exibe atalho direto para marcar como Lido
  await page.getByRole('button', { name: /75% · Progresso/ }).click();
  await progressDialog.getByLabel('Página atual').fill('250');
  await expect(progressDialog.getByRole('button', { name: 'Marcar como Lido' })).toBeVisible();
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();

  const hundredShortcut = page.getByRole('region', { name: 'Atalho para concluir leitura' });
  await expect(hundredShortcut).toBeVisible();

  // 4. Atalho "Marcar como Lido" ajusta 100%, sugere Data de término em formato BR e abre painel pulável ("Agora não")
  await hundredShortcut.getByRole('button', { name: 'Marcar como Lido' }).click();
  const closureDialog = page.getByRole('dialog', { name: 'Leitura concluída' });
  await expect(closureDialog).toBeVisible();
  await expect(closureDialog.getByLabel('Data de término', { exact: true })).toHaveValue(
    /^\d{2}\/\d{2}\/\d{4}$/,
  );
  await closureDialog.getByRole('button', { name: 'Agora não' }).click();
  await expect(closureDialog).toBeHidden();

  await expect(page.getByLabel('Estado de leitura')).toHaveValue('lido');
  await expect(page.getByLabel('Data de término', { exact: true })).toHaveValue(
    /^\d{2}\/\d{2}\/\d{4}$/,
  );
  await expect(page.getByText('Página 250 de 250 (100%)')).toBeVisible();

  // 5. Avaliação com meias estrelas (4,5★) + impressão geral privada, parcial e removível
  const evalSection = page.getByRole('region', { name: 'Sua Avaliação' });
  await evalSection.getByRole('button', { name: '4,5 estrelas' }).click();
  await expect(evalSection).toContainText('4,5 / 5,0');

  await evalSection
    .getByLabel('Impressão geral (100% privada)')
    .fill('Narrativa envolvente através das gerações.');
  await evalSection.getByRole('button', { name: 'Salvar impressão' }).click();
  await expect(page.getByRole('status')).toContainText('Impressão geral salva');

  // Remove estrelas mantendo impressão e Favorito (avaliação parcial permitida)
  await evalSection.getByRole('button', { name: 'Remover estrelas' }).click();
  await expect(evalSection.getByLabel('Impressão geral (100% privada)')).toHaveValue(
    'Narrativa envolvente através das gerações.',
  );
  await expect(headerFav).toHaveAttribute('aria-pressed', 'true');

  // Atribui 4,5 estrelas novamente e recarrega para confirmar persistência
  await evalSection.getByRole('button', { name: '4,5 estrelas' }).click();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Sua Avaliação' })).toContainText('4,5 / 5,0');
  await expect(headerFav).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // 6. Transição Lido -> Lendo (releitura): preserva Avaliação e Favorito, zera progresso e sugere atualizar data_inicio
  await page.getByLabel('Estado de leitura').selectOption('lendo');
  await expect(page.getByText('Página 0 de 250 (0%)')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sua Avaliação' })).toContainText('4,5 / 5,0');
  await expect(headerFav).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  const rereadBanner = page.getByRole('region', {
    name: 'Sugestão de data de início da releitura',
  });
  await expect(rereadBanner).toBeVisible();
  await expect(rereadBanner).toContainText('10/01/2026');
  await rereadBanner.getByRole('button', { name: 'Atualizar para hoje' }).click();
  await expect(rereadBanner).toBeHidden();
  await expect(page.getByLabel('Data de início', { exact: true })).not.toHaveValue('10/01/2026');

  // Avança para 40% (página 100) antes de abandonar
  await page.getByRole('button', { name: /0% · Progresso/ }).click();
  await progressDialog.getByLabel('Página atual').fill('100');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(page.getByText('Página 100 de 250 (40%)')).toBeVisible();

  // 7. Transição Lendo -> Abandonado: preserva progresso, remove Favorito, exibe 6 chips + nota + estrelas
  await page.getByLabel('Estado de leitura').selectOption('abandonado');
  const abandonDialog = page.getByRole('dialog', { name: 'Pausa definitiva' });
  await expect(abandonDialog).toBeVisible();
  await expect(abandonDialog).toContainText('40%');

  for (const chipLabel of [
    'Não me prendeu',
    'Escrita ou ritmo',
    'Não é meu estilo',
    'Gatilho ou tema pesado',
    'Momento errado',
    'Outro',
  ]) {
    await expect(abandonDialog.getByRole('button', { name: chipLabel, exact: true })).toBeVisible();
  }

  await abandonDialog.getByRole('button', { name: 'Momento errado', exact: true }).click();
  await abandonDialog.getByLabel('Nota curta (opcional)').fill('Volto quando tiver mais calma.');
  await abandonDialog.getByRole('button', { name: '3,5 estrelas' }).click();
  await abandonDialog.getByRole('button', { name: 'Salvar motivo' }).click();
  await expect(abandonDialog).toBeHidden();

  await expect(headerFav).toBeDisabled();
  await expect(headerFav).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.getByText('Momento errado')).toBeVisible();
  await expect(page.getByText('Volto quando tiver mais calma.')).toBeVisible();
  await expect(page.getByText('Página 100 de 250 (40%)')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sua Avaliação' })).toContainText('3,5 / 5,0');

  // 8. Transição Abandonado -> Lendo: preserva progresso (40%) e limpa Motivo de abandono
  await page.getByLabel('Estado de leitura').selectOption('lendo');
  await expect(page.getByText('Página 100 de 250 (40%)')).toBeVisible();
  await expect(page.getByText('Momento errado')).toHaveCount(0);

  // 9. Transição Qualquer -> Não iniciado com Avaliação existente exige confirmação
  await page.getByLabel('Estado de leitura').selectOption('nao_iniciado');
  const confirmResetDialog = page.getByRole('dialog', { name: 'Voltar para Não iniciado?' });
  await expect(confirmResetDialog).toBeVisible();

  // Cancelar mantém estado e Avaliação
  await confirmResetDialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(confirmResetDialog).toBeHidden();
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('lendo');
  await expect(page.getByRole('region', { name: 'Sua Avaliação' })).toContainText('3,5 / 5,0');

  // Confirmar limpa Avaliação, Favorito e zera progresso
  await page.getByLabel('Estado de leitura').selectOption('nao_iniciado');
  await confirmResetDialog.getByRole('button', { name: 'Limpar e voltar' }).click();
  await expect(confirmResetDialog).toBeHidden();
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('nao_iniciado');
  await expect(page.getByText('0% de 250 páginas')).toBeVisible();
  await expect(headerFav).toBeDisabled();

  await page.reload();
  await expect(page.getByLabel('Estado de leitura')).toHaveValue('nao_iniciado');
  await expect(
    page.getByText('A Avaliação e o Favorito ficam disponíveis assim que você iniciar a leitura'),
  ).toBeVisible();

  // 10. Livro SEM total de páginas: progresso apenas por percentual (current_page = null)
  await createBookViaUi(page, {
    title: 'Escutando em Audiobook',
    author: 'Narradora Exemplo',
  });
  await page.getByLabel('Estado de leitura').selectOption('lendo');
  await page.getByRole('button', { name: /Progresso/ }).click();
  await expect(progressDialog.getByLabel('Percentual concluído (%)')).toBeVisible();
  await expect(progressDialog.getByLabel('Página atual')).toHaveCount(0);
  await progressDialog.getByLabel('Percentual concluído (%)').fill('60');
  await progressDialog.getByRole('button', { name: 'Salvar progresso' }).click();
  await expect(page.getByText('60% concluído')).toBeVisible();
});
