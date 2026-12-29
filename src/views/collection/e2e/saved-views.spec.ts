import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../../../../tests/setup/playwright-fixtures';

/** A list the mock server knows. The saved views come from the server (G-70). */
const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;

test('saved views come from the server and change the list order (320)', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('get_saved_views')) asked.push(request.url());
  });
  await page.goto(LIST);
  await expect(page.getByText('ORNEK-0001', { exact: true }).first()).toBeVisible();
  const view = page.getByRole('radio', { name: 'Başlığa göre tersten' });
  await expect(view).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Tümü' })).toBeChecked();
  expect(asked).toHaveLength(1);
  expect(new URL(asked[0] ?? '').searchParams.get('doctype')).toBe('Örnek Kayıt');

  await view.focus();
  await page.keyboard.press('Space');
  await expect(view).toBeChecked();
  await expect(page).toHaveURL(/saved=baslik-ters/);
  await expect(page).toHaveURL(/sort=title/);
  await expect(page).toHaveURL(/direction=desc/);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const smallest = await page
    .locator('.collection-saved')
    .evaluate((element) =>
      Math.min(
        ...[...element.querySelectorAll('span')].map((node) =>
          parseFloat(getComputedStyle(node).fontSize),
        ),
      ),
    );
  expect(smallest).toBeGreaterThanOrEqual(14);
  const axe = await new AxeBuilder({ page }).include('.collection-saved').analyze();
  expect(axe.violations).toEqual([]);
});

test('an 80 letter view name without spaces is shown whole (320)', async ({ page }) => {
  const label = 'Uzungörünümadı'.repeat(6).slice(0, 80);
  await page.setViewportSize({ width: 320, height: 568 });
  // The service worker answers the mock requests, so the test answers this one before it is sent.
  await page.addInitScript((name) => {
    const send = window.fetch;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      return url.includes('get_saved_views')
        ? Promise.resolve(
            Response.json({ message: { views: [{ id: 'uzun', label: name, query: {} }] } }),
          )
        : send(input, init);
    };
  }, label);
  await page.goto(LIST);
  const option = page.locator('.collection-saved-option', { hasText: label });
  await expect(option).toBeVisible();
  const box = await option.evaluate((element) => {
    const text = document.createRange();
    text.selectNodeContents(element.querySelector('span') as HTMLElement);
    const inner = text.getBoundingClientRect();
    const outer = element.getBoundingClientRect();
    const list = (element.closest('.collection') as HTMLElement).getBoundingClientRect();
    return {
      insideOption: inner.left >= outer.left && inner.right <= outer.right,
      insideHeight: inner.top >= outer.top && inner.bottom <= outer.bottom,
      insideList: outer.left >= list.left && outer.right <= list.right,
    };
  });
  expect(box).toEqual({ insideOption: true, insideHeight: true, insideList: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
