import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

const changeLanguage = (page: Page, language: string) =>
  page.evaluate(
    (detail) => window.dispatchEvent(new CustomEvent('harness:language', { detail })),
    language,
  );

test('a language change keeps the unsaved text, the focus and the caret', async ({
  page,
}, testInfo) => {
  await page.goto('/src/views/record/harness/?scenario=country&lang=en');
  const currency = page.getByRole('textbox', { name: 'Currency' });
  await currency.fill('DRAFT');
  await currency.press('ArrowLeft');
  await currency.press('ArrowLeft');
  // The same element must stay. A form that is built again would lose this mark.
  await currency.evaluate((element) => element.setAttribute('data-same', ''));
  const scroll = await page.evaluate(() => window.scrollY);

  await changeLanguage(page, 'tr');

  const translated = page.getByRole('textbox', { name: 'Para birimi' });
  await expect(translated).toBeFocused();
  await expect(translated).toHaveValue('DRAFT');
  await expect(translated).toHaveAttribute('data-same', '');
  expect(await translated.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(3);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scroll)).toBeLessThan(80);
  await expect(page.getByText('1 kaydedilmemiş değişiklik')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // The save button has just become active and fades out of its inactive colour.
  // On a slow machine axe read the first frame of that fade. Measure at the end value.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      const end = animation.effect?.getComputedTiming().endTime;
      if (typeof end === 'number' && Number.isFinite(end)) animation.finish();
    }
  });
  const axe = await new AxeBuilder({ page }).include('.rv-root').analyze();
  expect(axe.violations).toEqual([]);
  await testInfo.attach('language-change', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // Typing goes on at the caret, and the save sends the draft.
  await page.keyboard.type('-');
  await page.getByRole('button', { name: /^Kaydet/ }).click();
  await expect(page.locator('main')).toHaveAttribute('data-saved', '{"currency":"DRA-FT"}');
});

test('the language button of the app keeps the unsaved text of an open record', async ({
  page,
}) => {
  await page.goto(`/ornek/${encodeURIComponent('örnek-kayıt')}/ORNEK-0003`);
  const field = page.getByRole('textbox', { name: /Örnek başlık/ });
  await field.fill('Yarım kalan yazı');
  await field.evaluate((element) => element.setAttribute('data-same', ''));

  const menu = page.getByRole('button', { name: 'Menüyü aç' });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.shell-lang .ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: 'English (UK)' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');

  await expect(page.locator('[data-same]')).toHaveValue('Yarım kalan yazı');
  await expect(page.locator('.rv-sync-badge--dirty')).toHaveText('1 unsaved change');
});
