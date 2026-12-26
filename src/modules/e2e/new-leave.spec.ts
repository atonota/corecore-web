import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * New leave request form (AJA-4346). The e2e build answers the API with the MSW worker.
 * The worker serves the form defaults, the leave types and creation (`src/mocks/handlers.ts`).
 */
const FORM_PATH = '/hr/new';
// One long word with no space. The same name is in `src/mocks/fixtures.ts`.
const LONG_TYPE = 'Örnekuzunveboşluksuzyazılmışizintürüadıdır';

// The select popup has opening motion. Reduced motion keeps the key and tap sequences stable.
test.use({ reducedMotion: 'reduce' });

const heading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Yeni izin talebi', exact: true });

const popup = (page: Page) =>
  page.locator('.atonota-select-popup:not(.ant-select-dropdown-hidden)');
const typeBox = (page: Page) =>
  page.locator('.leave-field', { has: page.getByRole('combobox', { name: 'İzin türü' }) });

// The browser's Turkish locale chooses the space between the number and the unit.
function dayLabel(page: Page, days: number) {
  return page.evaluate(
    (value) =>
      new Intl.NumberFormat('tr-TR', {
        style: 'unit',
        unit: 'day',
        unitDisplay: 'long',
      }).format(value),
    days,
  );
}

async function coarse(page: Page) {
  return page.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
}

/** Presses with the page's own pointer: tap on a touch screen, click otherwise. */
async function press(page: Page, target: ReturnType<Page['locator']>) {
  if (await coarse(page)) await target.tap();
  else await target.click();
}

test('ana sayfadaki "Yeni izin talebi" düğmesi forma gider', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni izin talebi', exact: true }).click();
  await expect(page).toHaveURL(/\/hr\/new$/);
  await expect(heading(page)).toBeVisible();
});

test('izin listesindeki "Yeni talep" bağlantısı forma gider', async ({ page }) => {
  await page.goto('/hr');
  await page.getByRole('link', { name: 'Yeni talep', exact: true }).click();
  await expect(page).toHaveURL(/\/hr\/new$/);
  await expect(heading(page)).toBeVisible();
});

test('adres doğrudan açılınca form, bölümler ve alan kaynakları gelir', async ({ page }) => {
  await page.goto(FORM_PATH);
  await expect(heading(page)).toBeVisible();
  const person = page.getByRole('region', { name: 'Kişi bilgisi' });
  await expect(person.getByLabel('Ad', { exact: true })).toHaveValue('Örnek Kişi');
  await expect(person.getByText('Personel kaydından geldi.')).toBeVisible();
  await expect(person.getByText('İzin kayıtlarından hesaplandı.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'İzin bilgisi' })).toBeVisible();
  for (const name of ['Yardımcıyla yaz', 'Vazgeç', 'Talebi gönder']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect(page.locator('select')).toHaveCount(0);

  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }));
  expect(layout.page).toBeLessThanOrEqual(layout.viewport);
  const sizes = await page.locator('.module-page').evaluate((root) =>
    Array.from(root.querySelectorAll('p, h1, h2, label, button, input, textarea, span'))
      .filter((element) => element.getBoundingClientRect().width > 0 && element.textContent)
      .map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
  );
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
});

test('zorunlu alan boşsa hata alanın yanında yazar ve odak ilk hatalı alana gider', async ({
  page,
}) => {
  await page.goto(FORM_PATH);
  await expect(page.getByText('Personel kaydından geldi.')).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Talebi gönder', exact: true }));
  await expect(page.getByText('İzin türünü seçin.')).toBeVisible();
  await expect(page.getByText('Başlangıç tarihini yazın.')).toBeVisible();
  await expect(page.getByText('Bitiş tarihini yazın.')).toBeVisible();
  // The error text has its own colour; it is not the page text colour.
  const colours = await page.evaluate(() => {
    const error = document.querySelector('.leave-error');
    const label = document.querySelector('.leave-label');
    return error && label ? [getComputedStyle(error).color, getComputedStyle(label).color] : [];
  });
  expect(colours).toHaveLength(2);
  expect(colours[0]).not.toBe(colours[1]);
  await expect(page.getByRole('combobox', { name: 'İzin türü' })).toBeFocused();
  await expect(page.getByLabel('Başlangıç tarihi')).toHaveAttribute('aria-invalid', 'true');
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
});

test('form klavyeyle doldurulur ve gönderilir', async ({ page }) => {
  await page.goto(FORM_PATH);
  await expect(page.getByText('Personel kaydından geldi.')).toBeVisible();
  // No type is chosen yet. The balance label names no leave type.
  await expect(page.getByLabel('Kalan izin', { exact: true })).toHaveValue(
    await dayLabel(page, 14),
  );
  const type = page.getByRole('combobox', { name: 'İzin türü' });
  await type.focus();
  await page.keyboard.press('ArrowDown');
  await expect(popup(page)).toBeVisible();
  await expect(popup(page)).not.toHaveClass(/\batonota-popup-motion-(appear|enter)\b/);
  await expect(popup(page).locator('.ant-select-item-option-active')).toHaveText(
    'Örnek Mazeret İzni',
  );
  await page.keyboard.press('Enter');
  await expect(type).toHaveAttribute('aria-expanded', 'false');
  await expect(typeBox(page).locator('.ant-select-selector')).toHaveText('Örnek Mazeret İzni');
  // The balance and its label follow the chosen leave type.
  await expect(page.getByLabel('Kalan örnek mazeret izni', { exact: true })).toHaveValue(
    await dayLabel(page, 3),
  );
  await expect(page.getByLabel('Kalan yıllık izin')).toHaveCount(0);
  await page.getByLabel('Başlangıç tarihi').fill('2026-12-10');
  await page.getByLabel('Bitiş tarihi').fill('2026-12-11');
  await page.getByLabel('Açıklama').fill('Aile işi.');
  await page.getByRole('button', { name: 'Talebi gönder', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Talebiniz gönderildi\. Kayıt: ORNEK-IZIN-\d{4}/)).toBeVisible();
});

test('form fare ya da dokunmayla doldurulur ve gönderilir', async ({ page }) => {
  await page.goto(FORM_PATH);
  await expect(page.getByText('Personel kaydından geldi.')).toBeVisible();
  await press(page, typeBox(page).locator('.ant-select-selector'));
  await expect(popup(page)).toBeVisible();
  await press(
    page,
    popup(page).locator('.ant-select-item-option', { hasText: 'Örnek Yıllık İzin' }),
  );
  await expect(typeBox(page).locator('.ant-select-selector')).toHaveText('Örnek Yıllık İzin');
  await expect(page.getByLabel('Kalan örnek yıllık izin', { exact: true })).toHaveValue(
    await dayLabel(page, 14),
  );
  // The long label does not push the page wider than the screen.
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1] ?? 0);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
  await page.getByLabel('Başlangıç tarihi').fill('2026-12-14');
  await page.getByLabel('Bitiş tarihi').fill('2026-12-15');
  await press(page, page.getByRole('button', { name: 'Talebi gönder', exact: true }));
  const confirmation = page.getByText(/Talebiniz gönderildi\. Kayıt: ORNEK-IZIN-\d{4}/);
  await expect(confirmation).toBeVisible();
  const requestId = (await confirmation.innerText()).match(/ORNEK-IZIN-\d{4}/)?.[0] ?? '';
  expect(requestId).toMatch(/^ORNEK-IZIN-\d{4}$/);

  // Keep the in-memory mock record by returning through the app router.
  await press(page, page.getByRole('button', { name: 'Vazgeç', exact: true }));
  await expect(page).toHaveURL(/\/hr$/);
  const table = page.getByRole('table', { name: 'İzin talepleri' });
  const row = table.getByRole('row').filter({
    has: page.getByText(requestId, { exact: true }),
  });
  await expect(row.getByText('Örnek Kişi', { exact: true })).toBeVisible();
  await expect(row.getByRole('cell', { name: 'Örnek Yıllık İzin', exact: true })).toBeVisible();
});

test('boşluksuz uzun tür adı etiketi sarar ve sayfayı yana taşırmaz', async ({ page }) => {
  // The mock server lists a type whose name is one long word (`src/mocks/scenarios.ts`).
  await page.addInitScript(() =>
    sessionStorage.setItem('atonota.mock-senaryo', 'izin-uzun-tur-adi'),
  );
  await page.goto(FORM_PATH);
  await expect(page.getByText('Personel kaydından geldi.')).toBeVisible();
  await press(page, typeBox(page).locator('.ant-select-selector'));
  await expect(popup(page)).toBeVisible();
  await press(page, popup(page).locator('.ant-select-item-option', { hasText: LONG_TYPE }));
  await expect(popup(page)).toBeHidden();
  const balance = page.getByLabel(`Kalan ${LONG_TYPE.toLocaleLowerCase('tr')}`, { exact: true });
  await expect(balance).toHaveValue(await dayLabel(page, 5));
  const widths = await balance.evaluate((input) => {
    const label = (input as HTMLInputElement).labels?.[0];
    const field = label?.closest('.leave-field');
    return {
      page: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
      label: label?.scrollWidth ?? Number.NaN,
      field: field?.clientWidth ?? 0,
    };
  });
  expect(widths.label).toBeLessThanOrEqual(widths.field);
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
});

test('formda menü bağlantıları etkin sayfa olarak işaretlenmez', async ({ page }) => {
  await page.goto(FORM_PATH);
  await expect(heading(page)).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Ana gezinme' });
  test.skip(!(await nav.isVisible()), 'menü bu genişlikte kapalı');
  // The new-leave-request link is a task link. It opens the form and is never the current page (AJA-4347).
  const task = nav.getByRole('link', { name: 'Yeni izin talebi' });
  await expect(task).toHaveCount(1);
  await expect(task).toHaveAttribute('href', /\/hr\/new$/);
  await expect(task).not.toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'İzin talepleri' })).not.toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('"Vazgeç" önceki sayfaya döner', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Yeni izin talebi', exact: true }).click();
  await expect(heading(page)).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Vazgeç', exact: true }));
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Bekleyenler' })).toBeVisible();
});

test('"Yardımcıyla yaz" var olan yardımcı paneli açar', async ({ page }) => {
  await page.goto(FORM_PATH);
  await expect(heading(page)).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Yardımcıyla yaz', exact: true }));
  await expect(page.locator('#shell-assist')).toHaveAttribute('data-open', 'true');
});

test('dokunmalı ekranda form düğmelerinin dokunma alanı en az 48 px', async ({ page }) => {
  await page.goto(FORM_PATH);
  test.skip(!(await coarse(page)), 'yalnız dokunmalı işaretçi');
  for (const name of ['Yardımcıyla yaz', 'Vazgeç', 'Talebi gönder']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  }
});
