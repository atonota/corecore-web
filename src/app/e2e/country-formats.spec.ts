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
  US: { amount: '1,234,567.89', day: '11/27/2026', clock: '5:30 PM', first: 'Su' },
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

/** Answers the real panel's requests for one user and one list. The rest goes to the mock server. */
async function signIn(page: Page, language: string, locale: Record<string, unknown>) {
  await page.addInitScript(
    ({ language, locale }) => {
      const field = (fieldname: string, fieldtype: string, component: string, label: string) => ({
        fieldname,
        fieldtype,
        component,
        label,
        in_list_view: true,
        read_only: false,
        sensitivity: 'standard',
      });
      const real = window.fetch;
      window.fetch = async (input, init) => {
        const request = new Request(input, init);
        const json = (body: unknown) => Response.json(body);
        if (request.url.includes('shell.get_bootstrap')) {
          const body = (await (await real(request)).json()) as {
            message: { user: object; formatting: object };
          };
          const { message } = body;
          return json({
            message: {
              ...message,
              user: { ...message.user, language },
              formatting: { ...message.formatting, time_zone: 'Europe/Berlin' },
              locale,
            },
          });
        }
        if (request.url.includes('meta.get_doctype') && request.url.includes('Invoice'))
          return json({
            message: {
              catalog_version: 2,
              child_tables: {},
              meta_hash: 'a'.repeat(64),
              perm_version: 'b'.repeat(64),
              mobile_cache_allowed: false,
              schema: {
                name: 'Invoice',
                module: 'Accounts',
                sensitivity: 'standard',
                title_field: 'subject',
                search_fields: 'subject',
                sort_field: null,
                fields: [
                  field('subject', 'Data', 'input', 'Subject'),
                  field('due', 'Date', 'date-picker', 'Due date'),
                  field('sent', 'Datetime', 'date-time-picker', 'Sent'),
                  field('start', 'Time', 'time-picker', 'Start'),
                  field('spent', 'Duration', 'duration', 'Spent'),
                  field('total', 'Float', 'number', 'Total'),
                  { ...field('fee', 'Currency', 'number', 'Fee'), in_list_view: false },
                ],
              },
            },
          });
        // The longest text: two digits in every part, with seconds.
        if (request.url.includes('/Invoice/INV-1'))
          return json({
            data: {
              name: 'INV-1',
              doctype: 'Invoice',
              docstatus: 0,
              modified: '2026-12-22 17:55:00.000001',
              subject: 'Paper',
              due: '2026-12-28',
              sent: '2026-12-28 22:58:58',
              start: '22:58:58',
              total: 1234567.5,
            },
          });
        if (request.url.includes('/api/v2/document/Invoice'))
          return json({
            data: [
              {
                name: 'INV-1',
                subject: 'Paper',
                due: '2026-12-27',
                sent: '2026-12-27 14:30:00',
                start: '14:30:00',
                spent: 7654321,
                total: 1234567.5,
              },
            ],
            has_next_page: false,
          });
        return real(request);
      };
    },
    { language, locale },
  );
}

// German is not a UI language. The country's formats still come from the server.
for (const [source, locale] of [
  [
    'formats',
    {
      language_tag: 'en-GB',
      region: 'GB',
      formats: {
        locale: 'de-DE',
        date_format: 'dd.mm.yyyy',
        time_format: 'HH:mm',
        hour_cycle: 'h23',
        number_format: '#.###,##',
        currency: 'EUR',
        first_day_of_the_week: 'Monday',
        paper_size: 'A4',
      },
    },
  ],
  ['region', { language_tag: 'en-GB', region: 'DE' }],
] as const) {
  test(`a German profile in Germany gets English text and German formats (${source})`, async ({
    page,
  }) => {
    await signIn(page, 'de', locale);
    await page.goto('/accounts/invoice');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
    const list = page.locator('main');
    await expect(list).toContainText('27.12.2026');
    await expect(list).toContainText('14:30');
    await expect(list).toContainText('1.234.567,5');
    await expect(page.getByText('Due date').first()).toBeVisible();
  });
}

for (const [region, time, seconds] of [
  ['US', '2:30 PM', '7,654,321'],
  ['DE', '14:30', '7.654.321'],
] as const) {
  test(`the list writes times and durations as in ${region}`, async ({ page }) => {
    await signIn(page, 'en', { language_tag: 'en-GB', region });
    await page.goto('/accounts/invoice');
    const list = page.locator('main');
    await expect(list).toContainText(seconds);
    await expect(list.getByText(new RegExp(`^${time.replace(' ', '\\s')}$`)).first()).toBeVisible();
    await expect(list).not.toContainText('14:30:00');
  });
}

/** Measures a date or time box. The browser hides its inner text, so copies of the input show the needed size. */
const measureBox = (input: HTMLInputElement) => {
  const own = input.getBoundingClientRect();
  const box = (input.closest('.ant-input-affix-wrapper') ?? input).getBoundingClientRect();
  const copy = (width: string) => {
    const probe = input.cloneNode() as HTMLInputElement;
    probe.removeAttribute('id');
    probe.style.cssText = `position:absolute;visibility:hidden;transition:none;flex:none;box-sizing:content-box;width:${width};min-width:0;height:auto;min-height:0;padding:0;border:0`;
    input.after(probe);
    const { width: w, height: h } = probe.getBoundingClientRect();
    probe.remove();
    return { w, h };
  };
  const style = getComputedStyle(input);
  const room = own.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const oneLine = copy('max-content');
  const sameWidth = copy(`${own.width}px`);
  return {
    offCentre: Math.abs(own.y + own.height / 2 - (box.y + box.height / 2)),
    outside: Math.max(box.y - own.y, own.bottom - box.bottom, own.right - box.right, 0),
    // Text wider than the input must continue on a second line.
    cutSide: oneLine.w > own.width + 1 && sameWidth.h <= oneLine.h + 1,
    // The browser adds up to 4 px around the 24 px line for its own segment padding.
    cutBelow: sameWidth.h > room + 4 || input.scrollWidth > input.clientWidth,
    boxHeight: Math.round(box.height),
    fontSize: parseFloat(style.fontSize),
    touchHeight: Math.round(own.height),
  };
};

for (const hasTouch of [true, false]) {
  test.describe(`date boxes with ${hasTouch ? 'touch' : 'a mouse'}`, () => {
    test.use({ hasTouch, locale: 'en-US' });
    for (const width of [320, 375, 1280])
      test(`the whole date and time is in the middle of its box at ${width} px`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize({ width, height: 900 });
        await signIn(page, 'en', { language_tag: 'en-GB', region: 'US' });
        await page.goto('/accounts/invoice/INV-1');
        for (const type of ['date', 'datetime-local', 'time']) {
          const input = page.locator(`.rv-root input[type="${type}"]`);
          await expect(input).toBeVisible();
          const size = await input.evaluate(measureBox);
          await testInfo.attach(type, { body: JSON.stringify(size) });
          expect.soft(size.offCentre, type).toBeLessThanOrEqual(1);
          expect.soft(size.outside, type).toBe(0);
          expect.soft(size.cutSide, type).toBe(false);
          expect.soft(size.cutBelow, type).toBe(false);
          expect.soft(size.fontSize, type).toBe(16);
          // A mouse on a wide screen keeps the height of the other fields.
          if (hasTouch || width < 768)
            expect.soft(size.touchHeight, type).toBeGreaterThanOrEqual(48);
          else expect.soft(size.boxHeight, type).toBe(42);
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
  });
}

for (const name of ['Total', 'Fee'])
  test(`${name}: a wrong number shows the same keyboard focus line as a right one`, async ({
    page,
  }) => {
    await signIn(page, 'en', { language_tag: 'en-GB', region: 'US' });
    await page.goto('/accounts/invoice/INV-1');
    const input = page.getByRole('spinbutton', { name });
    const shadow = () =>
      input.evaluate((node) => {
        const box =
          node.closest('.ant-input-number-affix-wrapper') ?? node.closest('.ant-input-number');
        return getComputedStyle(box as Element).boxShadow;
      });
    // One full-colour line at the bottom, after the transition.
    const line = /rgb\([^)]+\) 0px -2px 0px 0px inset/;
    const tabInto = async () => {
      await page.getByRole('textbox', { name: 'Subject' }).focus();
      for (let step = 0; step < 40; step += 1) {
        if (await input.evaluate((node) => node === document.activeElement)) break;
        await page.keyboard.press('Tab');
      }
      await expect(input).toBeFocused();
    };
    await tabInto();
    await expect.poll(shadow).toMatch(line);
    const right = await shadow();
    await input.fill('1,2345');
    await input.press('Tab');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect.poll(shadow).not.toMatch(line);
    await tabInto();
    await expect.poll(shadow).toBe(right);
  });
