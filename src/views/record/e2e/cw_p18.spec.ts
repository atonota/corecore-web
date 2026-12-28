import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';

async function expectRecordDesign(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const checks = await page.locator('.rv-root').evaluate((root) => {
    const visibleText = [...root.querySelectorAll<HTMLElement>('*')].filter(
      (element) =>
        element.getClientRects().length > 0 &&
        [...element.childNodes].some(
          (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
        ),
    );
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      smallText: visibleText
        .filter((element) => Number.parseFloat(getComputedStyle(element).fontSize) < 14)
        .map((element) => element.textContent),
      fontFamily: getComputedStyle(root).fontFamily,
    };
  });
  expect(checks.overflow).toBeLessThanOrEqual(0);
  expect(checks.smallText).toEqual([]);
  expect(checks.fontFamily.trim()).toMatch(/^['"]?Outfit\b/);
  expect((await new AxeBuilder({ page }).include('.rv-root').analyze()).violations).toEqual([]);
}

test('CW-P18-A, CW-P18-B & CW-P18-C: record form saves single name, E.164 phone and Unicode e-mail', async ({
  page,
}) => {
  await page.goto('/src/views/record/harness/?scenario=cw-p18&region=JP&phoneFormat=international');
  await expect(page.getByRole('heading', { name: 'Contact', level: 1 })).toBeVisible();

  const surnameInput = page.getByLabel(/^Soyad/);
  const givenNameInput = page.getByLabel(/^Ad/);
  const readingInput = page.getByLabel(/^Okunuş/);
  const phoneInput = page.getByLabel(/^Telefon/);
  const emailInput = page.getByLabel(/^E-posta/);

  await expect(emailInput).toHaveAttribute('type', 'text');
  await expect(emailInput).toHaveAttribute('inputmode', 'email');
  await expect(phoneInput).toHaveAttribute('type', 'tel');

  const surnameBox = await surnameInput.boundingBox();
  const givenBox = await givenNameInput.boundingBox();
  expect((surnameBox?.y ?? 0) < (givenBox?.y ?? 0)).toBe(true);

  await page.keyboard.press('Tab');
  await phoneInput.focus();
  const focus = await phoneInput.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(focus.outline).toBe('none');
  expect(focus.shadow).toContain('inset');

  await givenNameInput.fill('Örnek');
  await readingInput.fill('örnek');
  await phoneInput.fill('+41 44 668 18 00');
  await emailInput.fill('kullanıcı@örnek.com.tr');
  await expectRecordDesign(page);

  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.locator('main')).toHaveAttribute('data-last-saved', /"\+41446681800"/);

  const savedJson = await page.locator('main').getAttribute('data-last-saved');
  const saved = JSON.parse(savedJson ?? '{}') as Record<string, unknown>;
  expect(saved).toMatchObject({
    first_name: 'Örnek',
    pronunciation: 'örnek',
    phone: '+41446681800',
    email_id: 'kullanıcı@örnek.com.tr',
  });
  await expect(phoneInput).toHaveValue('+41 44 668 18 00');
});

test('CW-P18-B: record form displays stored E.164 phone in server national or international format', async ({
  page,
}) => {
  await page.goto(
    '/src/views/record/harness/?scenario=cw-p18&mode=edit&region=CH&phoneFormat=national',
  );
  const phoneInput = page.getByLabel(/^Telefon/);
  await expect(phoneInput).toHaveValue('044 668 18 00');
  await expectRecordDesign(page);

  await page.goto(
    '/src/views/record/harness/?scenario=cw-p18&mode=edit&region=CH&phoneFormat=international',
  );
  await expect(page.getByLabel(/^Telefon/)).toHaveValue('+41 44 668 18 00');
});

test('CW-P18-B follow-up: uses user/company country over en-GB UI region, accepts real phone formats, rejects single digit and ignores untouched legacy phone', async ({
  page,
}) => {
  await page.goto(
    '/src/views/record/harness/?scenario=cw-p18&lang=en&uiRegion=GB&country=TR&phoneFormat=national',
  );
  await page.getByLabel(/^Ad/).fill('Örnek');
  const phoneInput = page.getByLabel(/^Telefon/);
  await phoneInput.fill('0212 555 01 23 dahili 104');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('main')).toHaveAttribute('data-last-saved', /"\+902125550123;ext=104"/);
  await expect(phoneInput).toHaveValue('0212 555 01 23 ext. 104');
  await expectRecordDesign(page);

  await page.goto(
    '/src/views/record/harness/?scenario=cw-p18&country=none&phoneFormat=international',
  );
  await page.getByLabel(/^Ad/).fill('Örnek');
  await page.getByLabel(/^Telefon/).fill('5');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByLabel(/^Telefon/)).toHaveAttribute('aria-invalid', 'true');
  await expectRecordDesign(page);

  await page.goto(
    '/src/views/record/harness/?scenario=cw-p18&mode=edit&legacyPhone=1&country=TR&phoneFormat=national',
  );
  await expect(page.getByLabel(/^Telefon/)).toHaveValue('212-555');
  await page.getByLabel(/^Ad/).fill('Örnek Güncel');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.locator('main')).toHaveAttribute(
    'data-last-saved',
    '{"first_name":"Örnek Güncel"}',
  );
  await expectRecordDesign(page);
});
