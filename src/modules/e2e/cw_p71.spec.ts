import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

test('permission removal keeps the next dialog and verifies a lost reply', async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    const rows = ['A', 'B'].map((name) => ({
      name,
      user: 'example',
      allow: 'Company',
      for_value: 'Example ' + name,
      apply_to_all_doctypes: 1,
    }));
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      if (path.endsWith('/api/v2/document/User%20Permission')) {
        return Response.json({ data: rows, has_next_page: false });
      }
      if (request.method === 'DELETE' && path.includes('/api/resource/User%20Permission/')) {
        const root = document.documentElement;
        root.dataset['writes'] = (root.dataset['writes'] ?? '') + path.slice(-1);
        await new Promise<void>((resolve) =>
          window.addEventListener('release', () => resolve(), { once: true }),
        );
        rows.shift();
        throw new TypeError('offline');
      }
      return send(request);
    };
  });
  await page.goto('/administration');
  const section = page.getByRole('region', { name: 'Kullanıcı izinleri ve kurallar' });
  const buttons = section.getByRole('button', { name: 'Sil', exact: true });
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'İzni sil' });
  await buttons.first().focus();
  await page.keyboard.press('Enter');
  await expect(confirm).toBeVisible();
  await confirm.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(confirm).toBeFocused();
  await expect
    .poll(() => confirm.evaluate((el) => getComputedStyle(el, '::before').height))
    .toBe('2px');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-writes', 'A');
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByRole('status')).toContainText('İşleniyor');
  await info.attach('pending', {
    body: await page.screenshot({ path: info.outputPath('pending.png') }),
    contentType: 'image/png',
  });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(buttons.first()).toBeFocused();
  await expect(buttons.first()).toHaveCSS('box-shadow', /inset/);
  await buttons.last().press('Enter');
  await expect(dialog).toContainText('Example B');
  await page.evaluate(() => window.dispatchEvent(new Event('release')));
  await expect(buttons).toHaveCount(1);
  await expect(dialog).toContainText('Example B');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(confirm).toBeEnabled();
  await expect(page.locator('html')).toHaveAttribute('data-writes', 'A');
  // The button colour fades in after the pending state. Measure contrast at rest.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null))),
  );
  const audit = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
  const body = dialog.locator('p').first();
  await expect(body).toHaveCSS('font-family', /^"?Outfit/);
  expect(
    await body.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(16);
  await page.addStyleTag({ content: '.atonota-dialog-content * {font-size: 2rem !important}' });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await info.attach('large-text', {
    body: await page.screenshot({ path: info.outputPath('large-text.png') }),
    contentType: 'image/png',
  });
});
