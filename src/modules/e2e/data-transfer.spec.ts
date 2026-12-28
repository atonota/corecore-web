// Data transfer page in the browser (G-97 part 3, AJA-2493).
// The page starts at 320 pixels. It does not overflow horizontally. Text is at least 14 pixels. There are no axe violations.
// Flow: template, upload, column mapping, error report, export and KVKK request.
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

const PATH = '/data-transfer';
const DOCTYPE = 'Örnek Kayıt';
const READABLE_HEADER = 'ID,Örnek başlık,Açıklama,İlgili kayıt,Kaynak kayıt,Gizli kayıt';

async function expectReadableLayout(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  const fontSizes = await page.locator('.module-page').evaluate((root) =>
    Array.from(root.querySelectorAll('p, h1, h2, label, button, li, dd, dt, [role="alert"]'))
      .filter((element) => element.getBoundingClientRect().width > 0)
      .map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
  );
  expect(fontSizes.length).toBeGreaterThan(0);
  expect(fontSizes.every((size) => size >= 14)).toBe(true);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
}

/** Picks an antd Select with the keyboard: focus, arrow down and Enter. The list carries a single option. */
async function choose(page: Page, label: string, option: string) {
  const input = page.getByLabel(label, { exact: true });
  await input.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.ant-select-item-option', { hasText: option }).last()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(
    page.locator('.ant-select-selection-item', { hasText: option }).first(),
  ).toBeVisible();
}

test('kullanıcı şablonu indirir, dosyayı yükler, eşler ve hata raporunu görür', async ({
  page,
}) => {
  await page.goto(PATH);
  await expect(page.getByRole('heading', { level: 1, name: 'Veri aktarımı' })).toBeVisible();
  const section = page.getByRole('region', { name: 'İçe aktar' });
  await choose(page, 'İçe aktarılacak kayıt türü', DOCTYPE);

  const templateDownload = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Şablonu indir' }).click();
  const template = await templateDownload;
  const header = (await readFile(await template.path(), 'utf8')).replace(/^\uFEFF/, '');
  expect(header.split('\r\n')[0]).toContain('Örnek başlık');

  await section.getByLabel('Aktarım dosyası').setInputFiles({
    name: 'veri.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Örnek başlık,Fazla\r\nA,1\r\n,2\r\n'),
  });
  await section.getByRole('button', { name: 'Dosyayı yükle' }).click();
  await expect(section.getByText('Dosyada 2 satır var.')).toBeVisible();
  await expectReadableLayout(page);

  await section.getByRole('button', { name: 'Aktarımı başlat' }).click();
  await section.getByRole('button', { name: 'Sonucu göster' }).click();
  const report = section.getByRole('list', { name: 'Hata raporu' });
  await expect(report.getByText(/^Satır 3:/)).toBeVisible();
  await expectReadableLayout(page);
});

test('dışa aktarım yalnız okunabilir alanları yazar', async ({ page }) => {
  await page.goto(PATH);
  const section = page.getByRole('region', { name: 'Dışa aktar' });
  await choose(page, 'Dışa aktarılacak kayıt türü', DOCTYPE);
  const download = page.waitForEvent('download');
  await section.getByRole('button', { name: 'CSV indir' }).click();
  const file = await download;
  const bytes = await readFile(await file.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const csv = bytes.subarray(3).toString('utf8');
  const [header = ''] = csv.split('\r\n');
  // The columns are only the readable fields the definition endpoint gives. The first column is the record ID.
  expect(header).toBe(READABLE_HEADER.replaceAll(',', ';'));
  await expectReadableLayout(page);
  await section.getByLabel('Sütun ayırıcı').press('ArrowDown');
  await page.locator('.ant-select-item-option').getByText('Virgül', { exact: true }).click();
  await section.getByRole('checkbox', { name: /BOM/ }).uncheck();
  const next = page.waitForEvent('download');
  await section.getByRole('button', { name: 'CSV indir' }).click();
  const plain = await readFile(await (await next).path());
  expect([...plain.subarray(0, 3)]).not.toEqual([0xef, 0xbb, 0xbf]);
  expect(plain.toString('utf8').split('\r\n')[0]).toBe(READABLE_HEADER);
  await expect(section.getByText(/kayıt indirildi\./)).toBeVisible();
  await expectReadableLayout(page);
});

test('kullanıcı kişisel veri indirme talebi açar', async ({ page }) => {
  await page.goto(PATH);
  const section = page.getByRole('region', { name: 'Kişisel verilerim' });
  await section.getByRole('button', { name: 'Verilerimi iste' }).click();
  await expect(
    section.getByText('Talebiniz alındı. Dosya hazır olunca e-posta adresinize bağlantı gelir.'),
  ).toBeVisible();
  await expectReadableLayout(page);
});

/** Opens a user record on the administration page. Returns the measurements of the record title. */
async function userTitleStyle(page: Page) {
  await expect(page.getByRole('heading', { name: 'Yönetim', level: 1 })).toBeVisible();
  const list = page.getByRole('list', { name: 'Kullanıcı listesi' });
  await list.getByRole('button', { name: /Örnek Çalışan/ }).click();
  const title = page.getByRole('heading', { name: 'Örnek Çalışan', level: 3 });
  await expect(title).toBeVisible();
  return title.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      fontSize: style.fontSize,
      marginTop: style.marginTop,
      marginBottom: style.marginBottom,
    };
  });
}

// AJA-3379: the page's CSS file stays in the browser. The rule must not leak into another module page.
test('veri aktarımı sayfası açıldıktan sonra başka modül sayfasının h3 başlığı değişmez', async ({
  page,
}) => {
  await page.goto('/administration');
  const expected = await userTitleStyle(page);

  await page.goto(PATH);
  await expect(page.getByRole('heading', { level: 1, name: 'Veri aktarımı' })).toBeVisible();
  // The page is not reloaded. So the CSS file of the data transfer page stays in the browser.
  await page.evaluate(() => {
    window.history.pushState({}, '', '/administration');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(await userTitleStyle(page)).toEqual(expected);
});
