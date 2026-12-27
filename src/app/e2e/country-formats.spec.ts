import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';

/**
 * Numbers, short dates, the clock and the calendar follow the user's country. Words follow the UI language.
 * The demo page `/_demo/locale` reads `locale.formats` of the boot data from the query string.
 */
const COUNTRIES = {
  US: ['mm/dd/yyyy', 'h12', '#,###.##', 'Sunday', 'USD', 'America/New_York'],
  DE: ['dd.mm.yyyy', 'h23', '#.###,##', 'Monday', 'EUR', 'Europe/Berlin'],
  BR: ['dd/mm/yyyy', 'h23', '#.###,##', 'Sunday', 'BRL', 'America/Sao_Paulo'],
  SA: ['dd/mm/yyyy', 'h12', '#,###.##', 'Sunday', 'SAR', 'Asia/Riyadh'],
} as const;

const EXPECTED = {
  US: { amount: '1,234,567.89', day: '11/27/2026', clock: '5:30 pm', first: 'Su' },
  DE: { amount: '1.234.567,89', day: '27.11.2026', clock: '23:30', first: 'Mo' },
  BR: { amount: '1.234.567,89', day: '27/11/2026', clock: '19:30', first: 'Su' },
  SA: { amount: '1,234,567.89', day: '27/11/2026', clock: '1:30 am', first: 'Su' },
} as const;

type Country = keyof typeof COUNTRIES;

async function open(page: Page, country: Country) {
  const [date_format, hour_cycle, number_format, first_day_of_the_week, currency, tz] =
    COUNTRIES[country];
  const formats = JSON.stringify({
    date_format,
    hour_cycle,
    number_format,
    first_day_of_the_week,
    currency,
  });
  const query = new URLSearchParams({ region: country, currency, tz, formats });
  await page.goto(`/_demo/locale?${query}`);
}

for (const country of Object.keys(COUNTRIES) as Country[]) {
  test(`${country}: amounts, dates and the calendar`, async ({ page }, testInfo) => {
    const expected = EXPECTED[country];
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, country);
    await expect(page.getByRole('status', { name: 'Amount' })).toContainText(expected.amount);
    await expect(page.getByRole('status', { name: 'Due day' })).toHaveText(expected.day);
    await expect(page.getByRole('status', { name: 'Closes' })).toContainText(expected.clock);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const due = page.getByRole('textbox', { name: 'Due day' });
    await expect(due).toHaveValue(expected.day);
    await due.click();
    const head = page.locator('.ant-picker-content thead th');
    await expect(head.first()).toHaveText(expected.first);
    // 1 November 2026 is a Sunday: the first column in a Sunday week, the last one in a Monday week.
    const cells = page.locator('.ant-picker-content tbody td');
    const column = await cells.evaluateAll(
      (all) => all.findIndex((td) => td.matches('.ant-picker-cell-in-view')) % 7,
    );
    expect(column).toBe(expected.first === 'Su' ? 0 : 6);
    await testInfo.attach(`calendar-${country}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  });
}

test('a typed amount is read as it is shown, and the language does not change it', async ({
  page,
}) => {
  await open(page, 'DE');
  const input = page.getByRole('spinbutton', { name: /Amount|Tutar/ });
  const value = page.getByTestId('amount-value');
  await expect(input).toHaveValue('1234,50');
  await input.fill('');
  await input.pressSequentially('1.234,56');
  await expect(value).toHaveText('1234.56');
  await expect(input).toHaveValue('1.234,56');

  // The language changes while the text is half typed: text, value, number format and draft stay.
  const draft = page.getByRole('textbox', { name: /Draft|Taslak/ });
  await draft.fill('Yarım kalan taslak');
  await expect(input).toHaveValue('1234,56');
  await page.getByRole('button', { name: 'Türkçe' }).click();
  await expect(page.getByRole('status', { name: 'Tutar' })).toContainText('1.234.567,89');
  await expect(page.getByRole('status', { name: 'Kapanış' })).toContainText('Kasım');
  await expect(input).toHaveValue('1234,56');
  await expect(value).toHaveText('1234.56');
  await expect(draft).toHaveValue('Yarım kalan taslak');
});

test('US format in Turkish: Turkish words, US numbers and typing', async ({ page }) => {
  await open(page, 'US');
  await page.getByRole('button', { name: 'Türkçe' }).click();
  await expect(page.getByRole('status', { name: 'Tutar' })).toContainText('1,234,567.89');
  await expect(page.getByRole('status', { name: 'Kapanış' })).toContainText('27 Kasım 2026 Cuma');
  await expect(page.getByRole('status', { name: 'Kapanış' })).toContainText('ÖS 5:30');
  const input = page.getByRole('spinbutton', { name: 'Tutar' });
  await input.fill('');
  await input.pressSequentially('1,234.56');
  await expect(page.getByTestId('amount-value')).toHaveText('1234.56');
  await input.press('Tab');
  await expect(input).toHaveValue('1234.56');
});
