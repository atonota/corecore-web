import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

/** CW-P83 part 4: the approvals page against the mock approvals server (CW-P209). */
async function open(page: Page, scenario?: string): Promise<void> {
  if (scenario) {
    await page.addInitScript(
      (name) => sessionStorage.setItem('atonota.mock-senaryo', name),
      scenario,
    );
  }
  await page.goto('/approvals');
}

test.describe('onaylar sayfası (CW-P83)', () => {
  test('iki modülün işi listelenir; dokununca ayrıntı açılır', async ({ page }) => {
    await open(page);
    const list = page.getByRole('list', { name: 'Onay bekleyen kayıtları' });
    await expect(list.getByRole('listitem')).toHaveCount(3, { timeout: 20_000 });
    await expect(list.getByText('HR-LAP-2026-00014')).toBeVisible();
    await expect(list.getByText('ACC-PINV-2026-00021')).toBeVisible();
    await list.getByRole('listitem').nth(2).getByRole('button').click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('ACC-PINV-2026-00021')).toBeVisible();
    await expect(sheet.getByText('Accounts')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('bekleyen iş yoksa sayfa bunu açıkça söyler', async ({ page }) => {
    await open(page, 'onay-yok');
    await expect(page.getByText('Onayınızı bekleyen iş yok.')).toBeVisible({ timeout: 20_000 });
  });
});
