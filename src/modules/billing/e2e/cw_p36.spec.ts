import { expect, test } from '../../../../tests/setup/playwright-fixtures';

test('CW-P36-C suspended team can reach payments, inspect a card and copy the reference', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.documentElement.dataset['copied'] = value;
        },
      },
    });
  });
  await page.goto('/_demo/billing?suspended=1');
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('link', { name: 'Go to payments' }).click();
  await expect(page.locator('#payments')).toBeFocused();
  const row = page.getByRole('button', { name: /4242/ });
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Missing viewport');
  if (viewport.width < 768 || viewport.height < 500) {
    await row.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect
      .poll(async () => Math.round((await sheet.boundingBox())?.height ?? 0))
      .toBe(Math.round(viewport.height * 0.8));
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  } else {
    await expect(page.getByRole('row', { name: /4242/ })).toBeVisible();
  }
  await page.getByText('Bank transfer and EFT').click();
  await page.getByRole('button', { name: 'Copy reference' }).click();
  await expect(page.getByText('Reference copied.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-copied', 'PRS-4821');
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', viewport.width);
});
