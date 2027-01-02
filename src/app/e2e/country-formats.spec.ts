import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { chooseDemoLanguage } from './demo-language';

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
  await expect(input).toHaveValue('1.234,50');
  await input.focus();
  await expect(input).toHaveValue('1234,50');
  await input.fill('');
  await input.pressSequentially('1.234,56');
  await expect(value).toHaveText('1234.56');
  await expect(input).toHaveValue('1.234,56');

  // The language changes while the text is half typed: text, value, number format and draft stay.
  const draft = page.getByRole('textbox', { name: /Draft|Taslak/ });
  await draft.fill('Yarım kalan taslak');
  await expect(input).toHaveValue('1.234,56');
  await chooseDemoLanguage(page, 'Türkçe');
  await expect(page.getByRole('status', { name: 'Tutar' })).toContainText('1.234.567,89');
  await expect(page.getByRole('status', { name: 'Kapanış', exact: true })).toContainText('Kasım');
  await expect(input).toHaveValue('1.234,56');
  await expect(value).toHaveText('1234.56');
  await expect(draft).toHaveValue('Yarım kalan taslak');
});

test('US format in Turkish: Turkish words, US numbers and typing', async ({ page }) => {
  await open(page, 'US');
  await chooseDemoLanguage(page, 'Türkçe');
  await expect(page.getByRole('status', { name: 'Tutar' })).toContainText('1,234,567.89');
  await expect(page.getByRole('status', { name: 'Kapanış', exact: true })).toContainText(
    '27 Kasım 2026 Cuma',
  );
  await expect(page.getByRole('status', { name: 'Kapanış', exact: true })).toContainText('ÖS 5:30');
  const input = page.getByRole('spinbutton', { name: 'Tutar' });
  await input.fill('');
  await input.pressSequentially('1,234.56');
  await expect(page.getByTestId('amount-value')).toHaveText('1234.56');
  await input.press('Tab');
  await expect(input).toHaveValue('1,234.56');
  await input.focus();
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
              child_tables: {
                Visit: {
                  name: 'Visit',
                  module: 'Accounts',
                  sensitivity: 'standard',
                  title_field: null,
                  search_fields: '',
                  sort_field: null,
                  fields: [
                    field('at', 'Datetime', 'date-time-picker', 'At'),
                    {
                      ...field('cost', 'Currency', 'number', 'Cost'),
                      depends_on: { field: 'paid', op: 'truthy', scope: 'parent' },
                    },
                  ],
                },
              },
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
                  { ...field('paid', 'Check', 'checkbox', 'Paid'), in_list_view: false },
                  {
                    ...field('tax', 'Currency', 'number', 'Tax'),
                    in_list_view: false,
                    depends_on: { field: 'paid', op: 'truthy', scope: 'doc' },
                  },
                  {
                    ...field('visits', 'Table', 'table', 'Visits'),
                    in_list_view: false,
                    options: 'Visit',
                  },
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
              paid: 1,
              tax: 5,
              visits: [{ name: 'V-1', at: '2026-12-28 22:58:58', cost: 7 }],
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

const caretOf = (input: HTMLInputElement) => [input.selectionStart, input.selectionEnd];

test('the record form groups the digits while the user is not in the field', async ({
  page,
}, testInfo) => {
  await signIn(page, 'en', { language_tag: 'en-GB', region: 'TR' });
  await page.goto('/accounts/invoice/INV-1');
  const total = page.getByRole('spinbutton', { name: 'Total' });
  const subject = page.getByRole('textbox', { name: 'Subject' });
  const changed = page.getByText(/unsaved change/);
  await expect(total).toHaveValue('1.234.567,5');
  await total.scrollIntoViewIfNeeded();
  await testInfo.attach('grouped', { body: await page.screenshot(), contentType: 'image/png' });

  // Tab selects the whole plain text, also after an earlier edit of the field.
  const tabInto = async () => {
    await subject.focus();
    for (let step = 0; step < 40; step += 1) {
      if (await total.evaluate((node) => node === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(total).toBeFocused();
  };
  await tabInto();
  await expect(total).toHaveValue('1234567,5');
  expect(await total.evaluate(caretOf)).toEqual([0, 9]);
  await testInfo.attach('focused', { body: await page.screenshot(), contentType: 'image/png' });
  await page.keyboard.press('Tab');
  await expect(total).toHaveValue('1.234.567,5');
  await expect(changed).toHaveCount(0);

  // A click puts the caret into the plain text: in the middle, and at the end.
  const box = await total.evaluate((node) => ({
    start: parseFloat(getComputedStyle(node).paddingLeft),
    width: node.clientWidth,
    middle: node.clientHeight / 2,
  }));
  await total.click({ position: { x: box.start + 30, y: box.middle } });
  await expect(total).toHaveValue('1234567,5');
  const [from, to] = await total.evaluate(caretOf);
  expect(from).toBe(to);
  expect(from).toBeGreaterThan(0);
  expect(from).toBeLessThan(9);
  await subject.click();
  await expect(changed).toHaveCount(0);
  await total.click({ position: { x: box.width - 4, y: box.middle } });
  expect(await total.evaluate(caretOf)).toEqual([9, 9]);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('25');
  await expect(total).toHaveValue('1234567,25');
  await subject.click();
  await expect(total).toHaveValue('1.234.567,25');
  await tabInto();
  expect(await total.evaluate(caretOf)).toEqual([0, 10]);
  await page.keyboard.type('9876543');
  await page.keyboard.press('Tab');
  await expect(total).toHaveValue('9.876.543');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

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
        for (const type of ['date', 'datetime-local', 'time', 'cell']) {
          // The cell is the date and time in a row of a table.
          const input = page.locator(
            type === 'cell'
              ? '.rv-table-scroll input[type="datetime-local"]'
              : `.rv-root input[type="${type}"]:not(.rv-table-scroll *)`,
          );
          await expect(input).toBeVisible();
          const size = await input.evaluate(measureBox);
          await testInfo.attach(type, { body: JSON.stringify(size) });
          expect.soft(size.offCentre, type).toBeLessThanOrEqual(1);
          expect.soft(size.outside, type).toBe(0);
          expect.soft(size.cutSide, type).toBe(false);
          expect.soft(size.cutBelow, type).toBe(false);
          expect.soft(size.fontSize, type).toBe(16);
          // A mouse on a wide screen keeps the height of the other fields.
          // The form follows its own width: beside the list (VIEW-13) a 1280 px screen gives it a phone column.
          const phoneForm =
            (await page.locator('.rv-root').first().getAttribute('data-rv-viewport')) === 'phone';
          if (hasTouch || width < 768 || phoneForm)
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

test('a long text without spaces stays inside the message', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await signIn(page, 'en', { language_tag: 'en-GB', region: 'US' });
  await page.goto('/accounts/invoice/INV-1');
  const tax = page.getByRole('spinbutton', { name: 'Tax' });
  await tax.fill('1234567890'.repeat(4));
  await tax.press('Tab');
  await page.getByRole('checkbox', { name: 'Paid' }).focus();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Save' }).click();
  const alert = page.locator('.rv-root').getByRole('alert');
  await expect(alert).toContainText('1234567890'.repeat(4));
  const extra = await alert.evaluate((node) =>
    [node, ...node.children, document.documentElement].map((element) =>
      Math.max(0, element.scrollWidth - element.clientWidth),
    ),
  );
  // An inline child has no client width, so only the box and the page count.
  expect([extra[0], extra.at(-1)]).toEqual([0, 0]);
  const right = await alert.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect().right - node.getBoundingClientRect().right;
  });
  expect(right).toBeLessThanOrEqual(0);
});

test('unclear text in a field that is hidden now stops the save and is not lost', async ({
  page,
}, testInfo) => {
  await signIn(page, 'en', { language_tag: 'en-GB', region: 'US' });
  // The form sends its requests through this shim, so it counts the writes.
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (input, init) => {
      const { method, url } = new Request(input, init);
      if (/^(?:POST|PUT)$/.test(method) && url.includes('/Invoice'))
        document.documentElement.dataset['writes'] = 'yes';
      return send(input, init);
    };
  });
  await page.goto('/accounts/invoice/INV-1');
  const boxes = ['Tax', 'Cost'].map((name) => page.getByRole('spinbutton', { name }));
  for (const box of boxes) {
    await box.fill('1,2345');
    await box.press('Tab');
  }
  const paid = page.getByRole('checkbox', { name: 'Paid' });
  await paid.focus();
  await page.keyboard.press('Space');
  for (const box of boxes) await expect(box).toHaveCount(0);
  await page.getByRole('button', { name: 'Save' }).focus();
  await page.keyboard.press('Enter');
  const alert = page.locator('.rv-root').getByRole('alert');
  await expect(alert).toContainText('Tax is hidden, but it still contains the text “1,2345”.');
  await expect(alert).toContainText('Visits, row 1, Cost is hidden');
  await expect(alert).toBeFocused();
  // The app header and the record header do not cover the message.
  const covered = await alert.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [8, height - 8].map(
      (at) => !node.contains(document.elementFromPoint(x + width / 2, y + at)),
    );
  });
  expect.soft(covered).toEqual([false, false]);
  expect(await alert.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('none');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await testInfo.attach('hidden-text', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await paid.focus();
  await page.keyboard.press('Space');
  await expect(alert).toHaveCount(0);
  for (const box of boxes) await expect(box).toHaveValue('1,2345');
  await expect(page.locator('html')).not.toHaveAttribute('data-writes', 'yes');
});
