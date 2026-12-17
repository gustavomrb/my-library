import zlib from 'node:zlib';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const API_ORIGIN = 'http://127.0.0.1:4101';
const USER_EMAIL = 'leitora@exemplo.com';
const INITIAL_PASSWORD = 'SenhaInicial123!';

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i]!;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createSolidPngBuffer(
  width: number,
  height: number,
  [r, g, b]: [number, number, number],
): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowSize;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(USER_EMAIL);
  await page.getByLabel('Senha').fill(INITIAL_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function getBlobState(
  request: APIRequestContext,
): Promise<{ urls: string[]; deletedUrls: string[] }> {
  const res = await request.get(`${API_ORIGIN}/__test/blobs`);
  expect(res.ok()).toBe(true);
  return (await res.json()) as { urls: string[]; deletedUrls: string[] };
}

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${API_ORIGIN}/__test/reset`);
  expect(res.ok()).toBe(true);
});

test('troca de capa na confirmação de /adicionar e na Ficha do Livro (busca externa, compressão Canvas <= 600px, substituição limpando blob anterior, rejeição > 300 KB, capa tipográfica e limpeza ao excluir Livro)', async ({
  page,
  request,
}) => {
  await signIn(page);

  // 1. Em /adicionar, busca "Duna", entra na confirmação e abre "Trocar capa"
  await page.goto('/adicionar');
  await page.getByLabel('Buscar por título, Autor ou ISBN').fill('Duna');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();

  const resultsList = page.getByRole('list', { name: 'Resultados da busca externa' });
  await resultsList.getByRole('button', { name: 'Escolher', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Confirmar Livro' })).toBeVisible();

  await page.getByRole('button', { name: 'Trocar capa' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trocar capa' });
  await expect(dialog).toBeVisible();

  // Seleciona a capa alternativa da edição em inglês na grade de busca externa
  const coverGrid = dialog.getByRole('list', { name: 'Opções de capa externa' });
  await expect(coverGrid.locator('li')).toHaveCount(2);
  await coverGrid
    .getByRole('button', { name: /Escolher capa de Dune \(English Edition\)/ })
    .click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  const bookId = page.url().split('/').pop()!;

  const coverImg = page.getByRole('img', { name: 'Capa de Duna' });
  await expect(coverImg).toBeVisible();
  await expect(coverImg).toHaveAttribute('src', '/icon.svg?cover=dune-en');

  // 2. Valida rejeição de upload > 300 KB pela API autenticada
  const oversizeStatus = await page.evaluate(async (id) => {
    const fd = new FormData();
    fd.append('bookId', id);
    fd.append(
      'file',
      new File([new Uint8Array(300 * 1024 + 10)], 'pesada.webp', { type: 'image/webp' }),
    );
    const res = await fetch('/api/covers/upload', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    return res.status;
  }, bookId);
  expect(oversizeStatus).toBe(413);

  // 3. Na Ficha do Livro, abre "..." -> "Trocar capa" e envia foto 1200x1800 (comprimida via Canvas para <= 600px)
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Trocar capa' }).click();
  await expect(dialog).toBeVisible();

  const firstPng = createSolidPngBuffer(1200, 1800, [212, 110, 146]);
  await dialog.getByLabel('Enviar foto da capa').setInputFiles({
    name: 'foto-original.png',
    mimeType: 'image/png',
    buffer: firstPng,
  });

  await expect(dialog).toBeHidden();
  await expect(page.getByText('Capa personalizada enviada com sucesso.')).toBeVisible();
  await expect(coverImg).toHaveAttribute('src', /^\/api\/__test\/blobs\//);

  const firstBlobUrl = (await coverImg.getAttribute('src'))!;
  const dimensions = await coverImg.evaluate((el: HTMLImageElement) => ({
    naturalWidth: el.naturalWidth,
    naturalHeight: el.naturalHeight,
  }));
  expect(dimensions.naturalWidth).toBeGreaterThan(0);
  expect(dimensions.naturalWidth).toBeLessThanOrEqual(600);
  expect(dimensions.naturalHeight).toBeLessThanOrEqual(900);

  let blobs = await getBlobState(request);
  expect(blobs.urls).toEqual([firstBlobUrl]);
  expect(blobs.deletedUrls).toEqual([]);

  // 4. Substitui por uma segunda foto -> apaga o blob anterior automaticamente
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Trocar capa' }).click();
  await expect(dialog).toBeVisible();

  const secondPng = createSolidPngBuffer(800, 1200, [106, 56, 80]);
  await dialog.getByLabel('Enviar foto da capa').setInputFiles({
    name: 'foto-nova.png',
    mimeType: 'image/png',
    buffer: secondPng,
  });

  await expect(dialog).toBeHidden();
  await expect(coverImg).not.toHaveAttribute('src', firstBlobUrl);
  const secondBlobUrl = (await coverImg.getAttribute('src'))!;

  blobs = await getBlobState(request);
  expect(blobs.urls).toEqual([secondBlobUrl]);
  expect(blobs.deletedUrls).toContain(firstBlobUrl);

  // 5. Retorna à capa tipográfica -> remove o blob atual e exibe fallback tipográfico
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Trocar capa' }).click();
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'Usar capa tipográfica' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Capa redefinida para capa tipográfica.')).toBeVisible();
  await expect(page.getByLabel('Capa tipográfica de Duna')).toBeVisible();

  blobs = await getBlobState(request);
  expect(blobs.urls).toEqual([]);
  expect(blobs.deletedUrls).toContain(secondBlobUrl);

  // 6. Envia uma terceira capa e exclui o Livro -> limpa o blob correspondente no CoverStorage
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Trocar capa' }).click();
  await expect(dialog).toBeVisible();

  const thirdPng = createSolidPngBuffer(600, 900, [180, 92, 124]);
  await dialog.getByLabel('Enviar foto da capa').setInputFiles({
    name: 'foto-final.png',
    mimeType: 'image/png',
    buffer: thirdPng,
  });
  await expect(dialog).toBeHidden();
  const thirdBlobUrl = (await coverImg.getAttribute('src'))!;

  blobs = await getBlobState(request);
  expect(blobs.urls).toEqual([thirdBlobUrl]);

  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('menuitem', { name: 'Excluir Livro' }).click();
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page).toHaveURL(/\/biblioteca/);

  blobs = await getBlobState(request);
  expect(blobs.urls).toEqual([]);
  expect(blobs.deletedUrls).toContain(thirdBlobUrl);

  // 7. Cadastro manual em /adicionar com envio de foto via "Trocar capa" antes de salvar
  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Caderno de Notas');
  await page.getByLabel('Autor', { exact: true }).fill('Autora Local');

  await page.getByRole('button', { name: 'Trocar capa' }).click();
  await expect(dialog).toBeVisible();
  const manualPng = createSolidPngBuffer(900, 1350, [145, 70, 102]);
  await dialog.getByLabel('Enviar foto da capa').setInputFiles({
    name: 'capa-manual.png',
    mimeType: 'image/png',
    buffer: manualPng,
  });
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText('Foto personalizada pronta para envio ao salvar o Livro.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Salvar Livro' }).click();
  await expect(page).toHaveURL(/\/livros\/[0-9a-f-]+$/);
  const manualCoverImg = page.getByRole('img', { name: 'Capa de Caderno de Notas' });
  await expect(manualCoverImg).toBeVisible();
  await expect(manualCoverImg).toHaveAttribute('src', /^\/api\/__test\/blobs\//);

  blobs = await getBlobState(request);
  expect(blobs.urls).toHaveLength(1);
});

test('seletor de capas exibe edições da Hardcover (PT primeiro) e mostra banner discreto de aviso em fallback', async ({
  page,
}) => {
  await signIn(page);

  await page.goto('/adicionar');
  await page.getByRole('button', { name: 'Cadastrar manualmente' }).click();
  await page.getByLabel(/^Título/).fill('Duna');
  await page.getByLabel('Autor', { exact: true }).fill('Frank Herbert');

  await page.getByRole('button', { name: 'Trocar capa' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trocar capa' });
  await expect(dialog).toBeVisible();

  // 1. Capas de edições da Hardcover aparecem com edição PT primeiro e deduplicadas
  const coverGrid = dialog.getByRole('list', { name: 'Opções de capa externa' });
  await expect(coverGrid.locator('li')).toHaveCount(2);
  await expect(coverGrid.locator('li').first()).toContainText('Duna');
  await expect(coverGrid.locator('li').first()).toContainText('Hardcover');
  await expect(
    coverGrid.getByRole('button', { name: 'Escolher capa de Duna (Hardcover)' }),
  ).toBeVisible();
  await expect(
    coverGrid.getByRole('button', { name: 'Escolher capa de Dune (English Edition) (Hardcover)' }),
  ).toBeVisible();
  await expect(dialog.getByRole('status')).toHaveCount(0);

  // 2. Fallback por token ausente (Quarto de Despejo): exibe banner discreto não bloqueante e mantém opções do Google Books
  await dialog.getByLabel('Buscar capa externa').fill('Quarto de Despejo');
  await dialog.getByRole('button', { name: 'Buscar', exact: true }).click();

  const warningBanner = dialog.getByRole('status');
  await expect(warningBanner).toBeVisible();
  await expect(warningBanner).toContainText('HARDCOVER_API_TOKEN');
  await expect(
    coverGrid.getByRole('button', { name: 'Escolher capa de Quarto de Despejo (Google Books)' }),
  ).toBeVisible();

  // 3. Fallback por rate-limit 429 (Mar Cerúleo): exibe aviso e permite selecionar capa da Open Library
  await dialog.getByLabel('Buscar capa externa').fill('A Casa no Mar Cerúleo');
  await dialog.getByRole('button', { name: 'Buscar', exact: true }).click();

  await expect(warningBanner).toBeVisible();
  await expect(warningBanner).toContainText('Limite de consultas da Hardcover');
  await coverGrid
    .getByRole('button', { name: 'Escolher capa de A Casa no Mar Cerúleo (Open Library)' })
    .click();
  await expect(dialog).toBeHidden();
});
