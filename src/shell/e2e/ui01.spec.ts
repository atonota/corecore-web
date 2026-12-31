import { expect, test } from '../../../tests/setup/playwright-fixtures';

test('UI01 kayıt sekmesi dar ekranda aynı adres ve taslakla tam sayfaya geçer', async ({
  page,
}) => {
  test.skip(
    test.info().project.name !== 'chromium-desktop' &&
      test.info().project.name !== 'webkit-desktop',
  );
  test.slow();
  const list = `/administration/${encodeURIComponent('örnek-kayıt')}`;
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`${list}?size=20`);
  await page.getByRole('link', { name: 'ORNEK-0003' }).first().press('Enter');
  const form = page.locator('[data-record-part="record"]');
  const input = form.getByRole('textbox', { name: /Örnek başlık/ });
  await expect(input).toHaveValue('Örnek veri 3');
  const address = page.url();
  expect(address).toContain(`${list}/ORNEK-0003?size=20`);
  await input.fill('Örnek taslak');
  for (const width of [320, 360, 375, 390, 844, 1024, 1440, 320, 1440]) {
    const height = width === 844 ? 390 : 900;
    await page.setViewportSize({ width, height });
    await expect(page.locator('[data-record-layout]')).toHaveAttribute(
      'data-record-layout',
      width < 768 || height < 500 ? 'page' : 'tab',
    );
    await expect(input).toHaveValue('Örnek taslak');
    expect(page.url()).toBe(address);
  }
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(form.getByRole('radio', { name: 'Form' })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await form.getByRole('radio', { name: 'Kayıtlar' }).press('Space');
  await expect(page.getByRole('button', { name: 'Düzenlemeye devam edin' })).toBeFocused();
});
