import { expect, test, type Page } from '@playwright/test';

const API_ORIGIN = 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';

declare global {
  interface Window {
    __emitScannedBarcode?: (code: string) => void;
    __getScannerStartCount?: () => number;
    __isScannerActive?: () => boolean;
  }
}

async function installBarcodeScannerStub(page: Page) {
  await page.addInitScript(() => {
    let startCount = 0;
    let active = false;
    let currentOnDetected: ((code: string) => void) | null = null;

    window.__BARCODE_SCANNER_STUB__ = {
      async start({ onDetected }) {
        startCount += 1;
        active = true;
        currentOnDetected = onDetected;
        return {
          stop() {
            active = false;
            currentOnDetected = null;
          },
        };
      },
    };

    window.__emitScannedBarcode = (code: string) => {
      if (!active || !currentOnDetected) {
        throw new Error('BarcodeScanner stub não está ativo no momento.');
      }
      const cb = currentOnDetected;
      active = false;
      currentOnDetected = null;
      cb(code);
    };

    window.__getScannerStartCount = () => startCount;
    window.__isScannerActive = () => active;
  });
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha').fill(INITIAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function waitForScannerReady(page: Page) {
  await expect(page.getByRole('dialog', { name: 'Escanear código de barras' })).toBeVisible();
  await expect
    .poll(async () => page.evaluate(() => window.__isScannerActive?.() ?? false))
    .toBe(true);
}

async function emitBarcode(page: Page, isbn: string) {
  await page.evaluate((code) => {
    window.__emitScannedBarcode?.(code);
  }, isbn);
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('leitor EAN-13 com sucesso, fluxo sequencial "Salvar e escanear próximo", aviso de duplicata e fallback manual pré-preenchido', async ({
  page,
}) => {
  await installBarcodeScannerStub(page);
  await signIn(page);

  // 1. Abre /adicionar (mesmo com posse contextual Lista de desejos, scanner deve pré-selecionar No acervo + Físico)
  await page.goto('/adicionar?posse=lista_de_desejos');
  await page.getByRole('button', { name: 'Escanear código de barras' }).click();
  await waitForScannerReady(page);

  // Escaneia "Duna" (9788576573135) -> confirmação enxuta pré-preenchida com No acervo, Físico, Série da Hardcover (sem /api/series/detect) e botão "Salvar e escanear próximo"
  let detectCallsForHardcoverScan = 0;
  const onRequest = (req: { method: () => string; url: () => string }) => {
    if (req.method() === 'POST' && req.url().includes('/api/series/detect')) {
      detectCallsForHardcoverScan += 1;
    }
  };
  page.on('request', onRequest);

  await emitBarcode(page, '9788576573135');

  await expect(page.getByRole('heading', { name: 'Confirmar Livro' })).toBeVisible();
  await expect(page.getByLabel(/^Título/)).toHaveValue('Duna');
  await expect(page.getByLabel('Autor', { exact: true })).toHaveValue('Frank Herbert');
  await expect(page.getByLabel('Nome da Série')).toHaveValue('Crônicas de Duna');
  await expect(page.getByLabel('Volume')).toHaveValue('1');
  await expect(page.getByText('Sugerido', { exact: true })).toBeVisible();
  expect(detectCallsForHardcoverScan).toBe(0);
  page.off('request', onRequest);
  await expect(
    page.getByRole('button', { name: 'No acervo', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Físico', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Salvar e escanear próximo' }),
  ).toBeVisible();

  // 2. Fluxo sequencial: clica em "Salvar e escanear próximo" -> salva Duna e reabre scanner imediatamente
  await page.getByRole('button', { name: 'Salvar e escanear próximo' }).click();
  await waitForScannerReady(page);

  const startsAfterFirst = await page.evaluate(() => window.__getScannerStartCount?.() ?? 0);
  expect(startsAfterFirst).toBe(2);

  // Escaneia 2º Livro na sequência: "Vidas Secas" (9788535914849 - BrasilAPI + Open Library)
  await emitBarcode(page, '9788535914849');

  await expect(page.getByRole('heading', { name: 'Confirmar Livro' })).toBeVisible();
  await expect(page.getByLabel(/^Título/)).toHaveValue('Vidas Secas');
  await expect(page.getByLabel('Autor', { exact: true })).toHaveValue('Graciliano Ramos');
  await expect(
    page.getByRole('button', { name: 'No acervo', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Físico', exact: true, pressed: true }),
  ).toBeVisible();

  // Salva o 2º Livro encerrando a sequência
  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Vidas Secas' })).toBeVisible();
  await expect(page.getByLabel('Situação de posse')).toHaveValue('no_acervo');

  // Confirma na Biblioteca que ambos os Livros físicos da sequência foram persistidos
  await page.goto('/biblioteca');
  await expect(page.getByText('Duna')).toBeVisible();
  await expect(page.getByText('Vidas Secas')).toBeVisible();

  // 3. Aviso de duplicata: volta a /adicionar e escaneia "Duna" novamente
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Escanear código de barras' }).click();
  await waitForScannerReady(page);
  await emitBarcode(page, '9788576573135');

  const duplicateAlert = page.getByRole('alert');
  await expect(duplicateAlert).toContainText('já está na sua Biblioteca');
  await expect(duplicateAlert.getByRole('link', { name: 'Abrir na Biblioteca' })).toBeVisible();

  // Volta para busca sem duplicar
  await page.getByRole('button', { name: 'Voltar para busca' }).click();

  // 3b. Leitura de código de barras quando Hardcover sofre 429 -> fallback Open Library + banner discreto de aviso
  await page.getByRole('button', { name: 'Escanear código de barras' }).click();
  await waitForScannerReady(page);
  await emitBarcode(page, '9786555321456');

  await expect(page.getByRole('heading', { name: 'Confirmar Livro' })).toBeVisible();
  await expect(page.getByLabel(/^Título/)).toHaveValue('A Casa no Mar Cerúleo');
  await expect(page.getByRole('status')).toContainText('Hardcover');
  await page.getByRole('button', { name: 'Voltar para busca' }).click();

  // 4a. Fallback manual quando ISBN não é encontrado nas bases externas
  await page.getByRole('button', { name: 'Escanear código de barras' }).click();
  await waitForScannerReady(page);
  await emitBarcode(page, '9788599999999');

  const scanFallback = page.getByRole('region', { name: 'Resultado do leitor de código de barras' });
  await expect(scanFallback).toContainText('9788599999999');
  await scanFallback.getByRole('button', { name: 'Cadastrar manualmente' }).click();

  await expect(page.getByRole('heading', { name: 'Cadastro manual' })).toBeVisible();
  await expect(page.getByLabel('ISBN')).toHaveValue('9788599999999');
  await expect(
    page.getByRole('button', { name: 'No acervo', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Físico', exact: true, pressed: true }),
  ).toBeVisible();

  // 4b. Fallback manual quando ocorre falha de rede / offline na consulta do ISBN
  await page.getByRole('button', { name: 'Voltar para busca' }).click();
  await page.route('**/api/books/isbn/9788599999998', (route) => route.abort('failed'));

  await page.getByRole('button', { name: 'Escanear código de barras' }).click();
  await waitForScannerReady(page);
  await emitBarcode(page, '9788599999998');

  await expect(scanFallback).toContainText('9788599999998');
  await scanFallback.getByRole('button', { name: 'Cadastrar manualmente' }).click();

  await expect(page.getByRole('heading', { name: 'Cadastro manual' })).toBeVisible();
  await expect(page.getByLabel('ISBN')).toHaveValue('9788599999998');
  await expect(
    page.getByRole('button', { name: 'No acervo', exact: true, pressed: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Físico', exact: true, pressed: true }),
  ).toBeVisible();
});
