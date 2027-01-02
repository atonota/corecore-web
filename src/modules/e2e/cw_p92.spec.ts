// CW-P92 in the browser: the user's Insights dashboards open inside the panel.
// The mock Insights server (`src/mocks/insights.ts`) has a full, an empty and a restricted dashboard.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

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
    Array.from(root.querySelectorAll('p, h1, h2, h3, a, button, th, td, time, [role="alert"]'))
      .filter((element) => element.getBoundingClientRect().width > 0)
      .map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
  );
  expect(fontSizes.length).toBeGreaterThan(0);
  expect(Math.min(...fontSizes)).toBeGreaterThanOrEqual(14);
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);
}

async function open(page: Page, title: string) {
  await page.goto('/dashboards');
  // The shell checks page permissions first. On a cold server this takes longer than 5 seconds.
  await expect(page.getByRole('heading', { level: 1, name: 'Panolar', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: `${title} panosunu aç`, exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: title, exact: true })).toBeVisible();
}

test('CW-P92-A pano panelde açılır, grafik, tablo ve hesaplama zamanı görünür', async ({
  page,
}) => {
  await open(page, 'Sales');
  await expect(page.getByRole('img', { name: /Sales by region/ })).toBeVisible();
  await expect(page.getByText(/^Hesaplama zamanı: .*2027/)).toBeVisible();
  // CW-P92-C: the same rows are readable as a table.
  const table = page.getByRole('table');
  await expect(table.getByRole('cell', { name: 'North', exact: true })).toBeAttached();
  await expect(table.getByRole('cell', { name: '120', exact: true })).toBeAttached();
  // The user stays in the panel. Editing opens the Insights editor on the same site.
  expect(new URL(page.url()).pathname).toBe('/dashboards');
  const edit = page.getByRole('link', { name: "Insights'ta düzenle" });
  await expect(edit).toHaveAttribute(
    'href',
    /\/insights\/workbook\/sales-workbook\/dashboard\/sales$/,
  );
  await expectReadableLayout(page);
});

test('CW-P92-B okunamayan veri söylenir ve sıfır gösterilmez', async ({ page }) => {
  await open(page, 'Payroll');
  await expect(page.getByText('Bu grafiğin verisini okuyamazsınız.')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('link', { name: "Insights'ta düzenle" })).toHaveCount(0);
  await expectReadableLayout(page);
});

test('grafiksiz pano bunu söyler', async ({ page }) => {
  await open(page, 'Empty board');
  await expect(page.getByText('Bu panoda grafik yok.')).toBeVisible();
});
