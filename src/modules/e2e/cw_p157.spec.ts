// CW-P157 (VIEW-20): the panel coverage page in the browser against the mock server.
// Each Playwright project gives its own viewport: 320 px first, then 390 px, tablet and desktop.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

async function useScenario(page: Page, scenario: string) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    scenario,
  ] as const);
}

async function layout(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('.module-page');
    const small = root
      ? Array.from(root.querySelectorAll('h1, h2, p, strong, li div, button'))
          .filter((el) => el.getBoundingClientRect().width > 0 && el.textContent?.trim())
          .filter((el) => Number.parseFloat(getComputedStyle(el).fontSize) < 14)
          .map((el) => el.textContent?.trim().slice(0, 30))
      : ['no page'];
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small,
    };
  });
}

test('CW-P157: coverage matrices keep core and packages apart', async ({ page }) => {
  await useScenario(page, 'moduller-acik');
  await page.goto('/administration/coverage');
  await expect(page.getByRole('heading', { level: 1, name: 'Panel kapsamı' })).toBeVisible({
    timeout: 30_000,
  });
  const gaps = page.getByRole('list', { name: 'Karşılığı olmayan yollar' });
  await expect(gaps.getByText('notes_list')).toBeVisible();
  await expect(gaps.getByText('Not özeti')).toBeVisible();
  const external = page.getByRole('list', { name: 'Dış paketler' });
  await expect(external.getByRole('listitem').filter({ hasText: 'Notlar' })).toContainText(
    'Kapsanıyor',
  );
  await expect(external.getByRole('listitem').filter({ hasText: 'tasks' })).toContainText(
    'Yetkisiz',
  );
  // The sample boot data has no core menu. The core matrix stays a separate, empty region.
  await expect(page.getByRole('region', { name: 'Çekirdek' })).toContainText('Ölçülecek yol yok.');

  const measured = await layout(page);
  expect(measured.overflow).toBeLessThanOrEqual(0);
  expect(measured.small).toEqual([]);

  // Keyboard: the refresh action is reachable and measures again.
  const refresh = page.getByRole('button', { name: 'Yeniden ölç' });
  await refresh.focus();
  await expect(refresh).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(gaps.getByText('notes_list')).toBeVisible();

  const axe = await new AxeBuilder({ page }).include('.module-page').analyze();
  expect(axe.violations).toEqual([]);
  await test.info().attach('cw-p157', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
});

test('CW-P157: 200 % text keeps the page inside 320 px', async ({ page }) => {
  await useScenario(page, 'moduller-acik');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/administration/coverage');
  await expect(page.getByRole('list', { name: 'Dış paketler' })).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => {
    document.querySelectorAll<HTMLElement>('.module-page').forEach((el) => {
      el.style.fontSize = `${Number.parseFloat(getComputedStyle(el).fontSize) * 2}px`;
    });
  });
  // Only this page is measured. The shell's own parts are not part of this task.
  const outside = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return Array.from(document.querySelectorAll('.module-page *'))
      .filter((el) => el.getBoundingClientRect().right > width + 1)
      .map((el) => el.textContent?.trim().slice(0, 30));
  });
  expect(outside).toEqual([]);
  await expect(page.getByRole('button', { name: 'Yeniden ölç' })).toBeVisible();
});

test('CW-P157: a reseller account cannot open the coverage page', async ({ page }) => {
  await useScenario(page, 'rol-reseller-admin');
  await page.goto('/administration/coverage');
  await expect(page.getByText(/Bu sayfayı açma yetkiniz yok/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Çekirdek' })).toHaveCount(0);
});
