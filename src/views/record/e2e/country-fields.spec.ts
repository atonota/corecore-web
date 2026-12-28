import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

/** Rows of the server's `config/country_formats.json`. */
const US = {
  locale: 'en-US',
  date_format: 'mm/dd/yyyy',
  time_format: 'HH:mm',
  hour_cycle: 'h12',
  number_format: '#,###.##',
  first_day_of_the_week: 'Sunday',
  paper_size: 'Letter',
};
const DE = {
  ...US,
  locale: 'de-DE',
  date_format: 'dd.mm.yyyy',
  hour_cycle: 'h23',
  number_format: '#.###,##',
  first_day_of_the_week: 'Monday',
  paper_size: 'A4',
};
const IN = { ...US, locale: 'en-IN', date_format: 'dd/mm/yyyy', number_format: '#,##,###.##' };

const open = (page: Page, formats: object | null, lang = 'en') =>
  page.goto(
    `/src/views/record/harness/?${new URLSearchParams({ scenario: 'country', lang, formats: JSON.stringify(formats) })}`,
  );
const saved = (page: Page) => page.locator('main');

for (const [name, formats, text, example] of [
  ['US', US, '12,34,567', '1,234.56'],
  ['DE', DE, '1.234.56', '1.234,56'],
  ['IN', IN, '12,34', '1,234.56'],
] as const) {
  test(`${name}: unclear text stays, shows the error and stops the save`, async ({
    page,
  }, testInfo) => {
    await open(page, formats);
    const amount = page.getByRole('spinbutton', { name: 'Amount' });
    await amount.fill('');
    await amount.pressSequentially(text);
    await expect(amount).not.toHaveAttribute('aria-invalid', 'true');
    await amount.press('Tab');
    await expect(amount).toHaveValue(text);
    await expect(amount).toHaveAttribute('aria-invalid', 'true');
    await expect(amount).toHaveAccessibleDescription(
      `Amount must be a valid number. Example: ${example}`,
    );
    await page.getByRole('button', { name: /^Save/ }).click();
    await expect(amount).toBeFocused();
    await expect(saved(page)).toHaveAttribute('data-saved', '');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).include('.rv-root').analyze();
    expect(axe.violations).toEqual([]);
    await testInfo.attach(`unclear-${name}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  });
}

test('a negative or too long number is neither changed nor saved', async ({ page }) => {
  await open(page, US);
  const price = page.getByRole('spinbutton', { name: 'Price' });
  await price.fill('');
  await price.pressSequentially('-5');
  await price.press('Tab');
  await expect(price).toHaveValue('-5');
  await expect(price).toHaveAccessibleDescription('Price cannot be negative.');
  const amount = page.getByRole('spinbutton', { name: 'Amount' });
  await amount.fill('1.234');
  // Straight to the button, without Tab.
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(amount).toHaveValue('1.234');
  await expect(amount).toBeFocused();
  await expect(saved(page)).toHaveAttribute('data-saved', '');
  // The box itself shows the error. Focus adds no ring or shadow around it.
  const box = page.locator('.ant-input-number-status-error').first();
  await expect(box).toBeVisible();
  expect(await box.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
});

test('a real paste behaves like typing', async ({ page }) => {
  await open(page, US);
  const amount = page.getByRole('spinbutton', { name: 'Amount' });
  // Copies from another field of the page, so no clipboard permission is needed.
  const paste = async (text: string) => {
    await page.evaluate((value) => {
      const source = document.createElement('textarea');
      source.id = 'paste-source';
      source.value = value;
      document.body.prepend(source);
      source.select();
    }, text);
    await page.locator('#paste-source').press('ControlOrMeta+c');
    await page.locator('#paste-source').evaluate((element) => element.remove());
    await amount.press('ControlOrMeta+a');
    await amount.press('ControlOrMeta+v');
  };
  await paste('1,2345');
  await expect(amount).toHaveValue('1,2345');
  await amount.press('Enter');
  await expect(amount).toHaveValue('1,2345');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(saved(page)).toHaveAttribute('data-saved', '');
  await paste('$1,234.56');
  await amount.press('Tab');
  await expect(amount).toHaveValue('1,234.56');
  await expect(amount).not.toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(saved(page)).toHaveAttribute('data-saved', '{"amount":1234.56}');
});

test('date fields show their value in words, and ISO is saved', async ({ page }) => {
  await open(page, US);
  const day = page.getByLabel('Invoice date', { exact: true });
  await expect(day).toHaveAccessibleDescription('November 12, 2026');
  await expect(page.getByLabel('Meeting', { exact: true })).toHaveAccessibleDescription(
    /November 12, 2026.*2:30\sPM/,
  );
  await expect(page.getByLabel('Start time', { exact: true })).toHaveAccessibleDescription(
    /2:30\sPM/,
  );
  await expect(page.getByRole('textbox', { name: 'Total' })).toHaveText('1,234,567.89');
  await day.fill('2026-12-01');
  await expect(day).toHaveAccessibleDescription('December 1, 2026');
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(saved(page)).toHaveAttribute('data-saved', '{"posting_date":"2026-12-01"}');

  await open(page, DE);
  await expect(day).toHaveAccessibleDescription('12 November 2026');
  await open(page, US, 'tr');
  await expect(page.getByLabel('Fatura tarihi', { exact: true })).toHaveAccessibleDescription(
    '12 Kasım 2026',
  );
  await open(page, null);
  await expect(page.locator('.rv-field-value-note')).toHaveCount(0);
});
