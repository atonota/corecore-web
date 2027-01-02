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

  async function act(page: Page, index: number, action: string) {
    const list = page.getByRole('list', { name: 'Onay bekleyen kayıtları' });
    await list
      .getByRole('listitem')
      .nth(index)
      .getByRole('button')
      .first()
      .click({ timeout: 20_000 });
    await page.getByRole('dialog').getByRole('button', { name: action }).click();
    return list;
  }

  test('CW-P83-A: onaylanan iş listeden çıkar ve sonuç yazar', async ({ page }) => {
    await open(page);
    const list = await act(page, 1, 'Onayla');
    await expect(page.getByText('HR-LAP-2026-00014 onaylandı.')).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list.getByText('HR-LAP-2026-00014')).toHaveCount(0);
  });

  test('CW-P83-B: başkasının onayladığı iş güncel durumla görünür', async ({ page }) => {
    await open(page);
    const list = await act(page, 0, 'Onayla');
    await expect(page.getByText(/HR-EXP-2026-00003 kaydını başka biri işledi/)).toBeVisible();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(page.getByText(/onaylandı/)).toHaveCount(0);
  });

  test('geri gönderme kısa neden ister; azaltılmış harekette hareket durur', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await act(page, 2, 'Geri gönder');
    const modal = page.getByRole('dialog', { name: 'Geri gönder ACC-PINV-2026-00021' });
    await modal.getByRole('button', { name: 'Geri gönder' }).click();
    await expect(modal.getByText('Kısa bir neden yazın.')).toBeVisible();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await modal.getByRole('textbox', { name: 'Neden' }).fill('Tarihler eksik.');
    await modal.getByRole('button', { name: 'Geri gönder' }).click();
    await expect(page.getByText('ACC-PINV-2026-00021 geri gönderildi.')).toBeVisible();
  });
});
