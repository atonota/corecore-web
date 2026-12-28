import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

/**
 * CW-P76: the language button of the panel keeps the draft and the focus of the open record.
 * The page is the real record route with the sample server (MSW). No live system is used.
 */
const RECORD = `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`;

async function chooseEnglish(page: Page) {
  const menu = page.getByRole('button', { name: 'Menüyü aç' });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.shell-lang .ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: 'English (UK)' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  // A narrow screen shows the menu as a drawer. Close it to get back to the form.
  const drawer = page.getByRole('dialog');
  if (await drawer.isVisible()) {
    await page.keyboard.press('Escape');
    if (await drawer.isVisible()) await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
}

/** Opens another address inside the app, as a link does. The page is not loaded again. */
const goInside = (page: Page, path: string) =>
  page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);

test('CW-P76-A: two edits, their count and the keyboard focus stay after a language change', async ({
  page,
}, testInfo) => {
  await page.goto(RECORD);
  const title = page.getByRole('textbox', { name: /Örnek başlık/ });
  const note = page.getByRole('textbox', { name: /Açıklama/ });
  await title.fill('Taslak başlık');
  await note.fill('Taslak not');
  await expect(page.locator('.rv-sync-badge--dirty')).toHaveText('2 kaydedilmemiş değişiklik');
  await title.evaluate((element) => element.setAttribute('data-same', ''));

  await chooseEnglish(page);

  const same = page.locator('[data-same]');
  await expect(same).toHaveValue('Taslak başlık');
  await expect(note).toHaveValue('Taslak not');
  await expect(page.locator('.rv-sync-badge--dirty')).toHaveText('2 unsaved changes');

  // Keyboard mode: Tab and Shift+Tab bring the focus back with a visible bottom line, no ring.
  await same.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(same).toBeFocused();
  await expect(page.locator('.rv-root')).toHaveAttribute('data-rv-kbd', 'true');
  const look = await same.evaluate((element) => {
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(look.outline).toBe('none');
  expect(look.shadow).toContain('inset');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      const end = animation.effect?.getComputedTiming().endTime;
      if (typeof end === 'number' && Number.isFinite(end)) animation.finish();
    }
  });
  const axe = await new AxeBuilder({ page }).include('.rv-root').analyze();
  expect(axe.violations).toEqual([]);
  await testInfo.attach('cw-p76-a', { body: await page.screenshot(), contentType: 'image/png' });

  // 200% text size: the draft stays and the page does not scroll sideways.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expect(same).toHaveValue('Taslak başlık');
  const wideText = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wideText).toBeLessThanOrEqual(0);
  await testInfo.attach('cw-p76-a-text-200', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
});

test('CW-P76-C: another record starts without the draft of the previous one', async ({ page }) => {
  await page.goto(RECORD);
  const title = page.getByRole('textbox', { name: /Örnek başlık/ });
  await title.fill('Başka kayda gitmemeli');
  await chooseEnglish(page);
  await expect(title).toHaveValue('Başka kayda gitmemeli');

  await goInside(page, `/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0002`);
  const next = page.getByRole('textbox', { name: /Örnek başlık/ });
  await expect(next).not.toHaveValue('');
  await expect(next).not.toHaveValue('Başka kayda gitmemeli');
  await expect(page.locator('.rv-sync-badge--dirty')).toHaveCount(0);
});
