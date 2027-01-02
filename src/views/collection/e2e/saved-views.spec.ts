import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../../../../tests/setup/playwright-fixtures';
import { isPhone } from './phone-helpers';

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

test('many saved views leave room for records and keep the selection in sight', async ({
  page,
  browserName,
}, testInfo) => {
  await page.addInitScript(() => {
    const send = window.fetch;
    const views = Array.from({ length: 24 }, (_, i) => ({
      id: 'view-' + (i + 1),
      label: i === 20 ? 'Uzungörünümadı'.repeat(6).slice(0, 80) : 'Örnek görünüm ' + (i + 1),
      query: i ? { sort: 'title', direction: 'desc' } : {},
    }));
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      return url.includes('get_saved_views')
        ? Promise.resolve(Response.json({ message: { views } }))
        : send(input, init);
    };
  });
  await page.goto(LIST + '?saved=view-24');
  const group = page.locator('.collection-saved');
  const options = group.locator('label');
  const last = group.getByRole('radio').last();
  const earlier = group.getByRole('radio', { name: 'Örnek görünüm 22' });
  await expect(options).toHaveCount(24);
  await expect(last).toBeChecked();
  await expect(page.getByText(/^ORNEK-\d{4}$/).first()).toBeVisible();
  const dir = process.env['AJA_SCREENSHOT_DIR'];
  if (dir) {
    await page.screenshot({ path: `${dir}/${testInfo.project.name}.png`, animations: 'disabled' });
  }
  if (!isPhone(page)) return;
  const height = await options.first().evaluate((node) => node.clientHeight);
  expect(await group.evaluate((node) => node.clientHeight)).toBeLessThanOrEqual(3 * height);
  await expect(options.last()).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 540, height: 640 });
  await expect(options.last()).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(options.last()).toBeInViewport({ ratio: 0.99 });
  await group.locator('span').evaluateAll((labels) => {
    for (const label of labels) label.style.fontSize = '200%';
  });
  const text = options.last().locator('span');
  await expect(text).toHaveCSS('font-size', '32px');
  const line = await text.evaluate((node) => parseFloat(getComputedStyle(node).lineHeight));
  expect(line).toBeGreaterThanOrEqual(32);
  await expect(options.last()).toBeInViewport({ ratio: 0.99 });
  await last.focus();
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.keyboard.press(tab);
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(earlier).toBeChecked();
  await expect(earlier).toBeFocused();
  await expect(options.nth(21)).toBeInViewport({ ratio: 0.99 });
  await expect(options.nth(21)).not.toHaveCSS('box-shadow', 'none');
  await page.keyboard.press('ArrowLeft');
  const long = options.nth(20);
  await expect(long.locator('input')).toBeFocused();
  await expect(long).not.toHaveCSS('box-shadow', 'none');
  const inside = await long.evaluate((node) => {
    const item = node.getBoundingClientRect();
    const list = node.parentElement?.getBoundingClientRect();
    return !!list && item.top >= list.top - 1 && item.bottom <= list.bottom + 1;
  });
  expect(inside).toBe(true);
  // Both pixels of the focus line must clear the fixed phone navigation.
  await expect
    .poll(() =>
      long.evaluate((node) => {
        const { left, width, bottom } = node.getBoundingClientRect();
        const barTop = document.querySelector('.shell-bar')?.getBoundingClientRect().top;
        const aboveBar = barTop !== undefined && bottom < barTop;
        return (
          aboveBar &&
          [0.5, 1.5].every((dy) =>
            node.contains(document.elementFromPoint(left + width / 2, bottom - dy)),
          )
        );
      }),
    )
    .toBe(true);
  if (dir) {
    await page.screenshot({ path: `${dir}/focus-${testInfo.project.name}.png` });
  }
  await page.keyboard.press('ArrowRight');
  await expect(earlier).toBeChecked();
  await page.keyboard.press(tab);
  await expect(earlier).not.toBeFocused();
  await options.first().click();
  await expect(options.first()).toBeInViewport({ ratio: 0.99 });
  await expect(page).toHaveURL(/saved=view-1(&|$)/);
  await page.goBack();
  await expect(earlier).toBeChecked();
  await expect(options.nth(21)).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('forced colors show the saved view focus even without a selection', async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(browserName === 'webkit', 'Playwright WebKit does not emulate forced colors on macOS.');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto(LIST + '?search=benzersiz');
  const group = page.locator('.collection-saved');
  const first = group.getByRole('radio').first();
  await expect(group.getByRole('radio', { name: 'Başlığa göre tersten' })).toBeVisible();
  await expect(group.locator(':checked')).toHaveCount(0);
  await first.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await expect(first).not.toBeChecked();
  const label = group.locator('label').first();
  const dir = process.env['AJA_SCREENSHOT_DIR'];
  if (dir) {
    await page.screenshot({ path: `${dir}/forced-${testInfo.project.name}.png` });
  }
  await expect(label).toHaveCSS('outline-style', 'solid');
  await expect(label).toHaveCSS('outline-width', '2px');
  await expect(label).toHaveCSS('outline-offset', '-2px');
  await expect(first).toHaveCSS('outline-style', 'none');
  await expect(label).toBeInViewport({ ratio: 0.99 });
  const canvasText = await label.evaluate((node) => getComputedStyle(node).color);
  await expect(label).toHaveCSS('outline-color', canvasText);
  await page.keyboard.press('Space');
  await expect(first).toBeChecked();
  await expect(label).toHaveCSS('outline-offset', '-2px');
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

test('a link that only names a view waits for the views (320)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  // The page holds the answer of the views until the test releases it, and records the list requests.
  await page.addInitScript(() => {
    const send = window.fetch;
    const state = window as unknown as { asked: string[]; release: (ok: boolean) => void };
    state.asked = [];
    const held = new Promise<boolean>((resolve) => {
      state.release = resolve;
    });
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('get_saved_views') && !(await held))
        return new Response('', { status: 500 });
      if (url.includes('/api/v2/document/')) state.asked.push(new URL(url, location.href).search);
      return send(input, init);
    };
  });
  const asked = () => page.evaluate(() => (window as unknown as { asked: string[] }).asked);
  const release = (ok: boolean) =>
    page.evaluate(
      (value) => (window as unknown as { release: (ok: boolean) => void }).release(value),
      ok,
    );

  await page.goto(LIST + '?saved=baslik-ters');
  const all = page.getByRole('radio', { name: 'Tümü' });
  await expect(all).toBeVisible();
  await expect(page.getByText('Kayıtlar yükleniyor.')).toBeVisible();
  await expect(all).not.toBeChecked();
  expect(await asked()).toEqual([]);
  await release(true);
  await expect(page.getByRole('radio', { name: 'Başlığa göre tersten' })).toBeChecked();
  await expect(page.getByText(/^ORNEK-\d{4}$/).first()).toBeVisible();
  expect((await asked()).filter((query) => !query.includes('title'))).toEqual([]);

  // The person leaves the wait with the keyboard.
  await page.goto(LIST + '?saved=baslik-ters');
  await expect(page.getByText('Kayıtlar yükleniyor.')).toBeVisible();
  await all.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('ORNEK-0001', { exact: true }).first()).toBeVisible();
  await expect(all).toBeChecked();
  await expect(page).not.toHaveURL(/saved=/);

  // A failed read says so and shows the whole list.
  await page.goto(LIST + '?saved=baslik-ters');
  await expect(page.getByText('Kayıtlar yükleniyor.')).toBeVisible();
  await release(false);
  const note = page.getByText('Kayıtlı görünümler yüklenemedi.');
  await expect(note).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('ORNEK-0001', { exact: true }).first()).toBeVisible();
  expect(
    await note.evaluate((element) => parseFloat(getComputedStyle(element).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const axe = await new AxeBuilder({ page }).include('.collection-viewbar').analyze();
  expect(axe.violations).toEqual([]);
});
