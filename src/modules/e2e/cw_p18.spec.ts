import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';

async function useScenario(page: Page, scenario: string) {
  await page.addInitScript(
    (value) => sessionStorage.setItem('atonota.mock-senaryo', value),
    scenario,
  );
}

async function expectDesignContract(page: Page, scopeSelector: string) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running'),
  );
  const metrics = await page.locator(scopeSelector).evaluate((root) => {
    const visibleText = [
      ...root.querySelectorAll<HTMLElement>('p, h1, h2, h3, label, button, input, [role="alert"]'),
    ].filter((element) => element.getBoundingClientRect().width > 0);
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      minFontSize: Math.min(
        ...visibleText.map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
      ),
      fontFamily: getComputedStyle(document.body).fontFamily,
    };
  });
  expect(metrics.overflow).toBeLessThanOrEqual(0);
  expect(metrics.minFontSize).toBeGreaterThanOrEqual(14);
  expect(metrics.fontFamily.trim()).toMatch(/^['"]?Outfit\b/);
  expect((await new AxeBuilder({ page }).include(scopeSelector).analyze()).violations).toEqual([]);
}

test('CW-P18-A & CW-P18-C: user invitation orders surname first for JP, saves single name and accepts Unicode e-mail', async ({
  page,
}) => {
  await useScenario(page, 'ulke-jp');
  await page.goto('/administration');
  // The lazy administration chunk loads on the first visit; a busy runner needs more time.
  await expect(page.getByRole('heading', { name: 'Yönetim', level: 1 })).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole('button', { name: 'Davet et', exact: true }).click();
  const emailInput = page.getByLabel(/^E-posta/);
  const surnameInput = page.getByLabel('Soyad', { exact: true });
  const givenNameInput = page.getByLabel('Ad', { exact: true });
  const readingInput = page.getByLabel('Okunuş', { exact: true });

  await expect(emailInput).toHaveAttribute('type', 'text');
  await expect(emailInput).toHaveAttribute('inputmode', 'email');

  const surnameBox = await surnameInput.boundingBox();
  const givenBox = await givenNameInput.boundingBox();
  const readingBox = await readingInput.boundingBox();
  expect(surnameBox).not.toBeNull();
  expect(givenBox).not.toBeNull();
  expect(readingBox).not.toBeNull();
  expect((surnameBox?.y ?? 0) < (givenBox?.y ?? 0)).toBe(true);
  expect((givenBox?.y ?? 0) < (readingBox?.y ?? 0)).toBe(true);

  await page.keyboard.press('Tab');
  await emailInput.focus();
  const focusStyle = await emailInput.evaluate((element) => {
    const style = getComputedStyle(element);
    return { outlineStyle: style.outlineStyle, boxShadow: style.boxShadow };
  });
  expect(focusStyle.outlineStyle).toBe('none');
  if (focusStyle.boxShadow !== 'none') {
    expect(focusStyle.boxShadow).toContain('inset');
  }

  await emailInput.fill('kullanıcı@örnek.com.tr');
  await givenNameInput.fill('Örnek');
  await readingInput.fill('örnek');
  await expectDesignContract(page, '.module-page');

  await page.getByRole('button', { name: 'Daveti gönder' }).click();
  await expect(page.getByText('Davet şu işlemleri yapacak:')).toBeVisible();
  await expect(page.getByText(/create_user: kullanıcı@örnek\.com\.tr/)).toBeVisible();

  await page.getByRole('button', { name: 'Onayla ve gönder' }).click();
  await expect(page.getByText('Davet gönderildi.')).toBeVisible();
  await expectDesignContract(page, '.module-page');
});

test('CW-P18-C: customer request form accepts Unicode e-mail without browser type="email"', async ({
  page,
}) => {
  await useScenario(page, 'rol-reseller-admin');
  await page.goto('/customers');
  await page.getByRole('button', { name: 'Yeni müşteri isteği', exact: true }).click();

  const emailInput = page.getByLabel('İletişim adresi');
  await expect(emailInput).toHaveAttribute('type', 'text');

  await page.getByLabel('Müşteri adı').fill('Örnek Müşteri');
  await emailInput.fill('kullanıcı@örnek.com.tr');
  await expectDesignContract(page, '.module-page');

  await page.getByRole('button', { name: 'İsteği gönder' }).click();
  await expect(page.getByText(/İsteğiniz gönderildi.*RCR-0001/)).toBeVisible();
});
