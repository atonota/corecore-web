import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

async function openAccount(page: Page, scenario: string) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    scenario,
  ] as const);
  await page.goto('/account');
  await page.getByRole('heading', { name: 'Hesap', exact: true, level: 1 }).waitFor();
  return page.getByRole('region', { name: 'Veli onayı' });
}

test('CW-P28-A DE 14 yaşında veli onayı ister', async ({ page, browserName }) => {
  const region = await openAccount(page, 'guardian-de');
  const input = region.getByLabel('Velinizin e-posta adresi');
  await expect(input).toBeVisible();
  expect(
    await region.evaluate((root) =>
      Array.from(root.querySelectorAll('h2,p,label,input,button')).every(
        (el) =>
          parseFloat(getComputedStyle(el).fontSize) >= 14 &&
          /^["']?Outfit( Variable)?["']?,/.test(getComputedStyle(el).fontFamily),
      ),
    ),
  ).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await input.fill('parent@example.test');
  await input.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  const send = region.getByRole('button', { name: 'Onay iste' });
  await expect(send).toBeFocused();
  await send.press('Enter');
  await expect(region.getByText('Velinizin onayını bekliyoruz.')).toBeVisible();
  await expect(input).toHaveCount(0);
});

test('CW-P28-B SE 14 yaşında adımı açmaz', async ({ page }) => {
  const response = page.waitForResponse((r) => r.url().endsWith('.get_guardian_consent'));
  const region = await openAccount(page, 'guardian-se');
  expect((await (await response).json()).message.guardian_consent_required).toBe(false);
  await expect(region).toHaveCount(0);
});

test('CW-P28-C bekleyen onayda iki seçenek kapalıdır', async ({ page }) => {
  const region = await openAccount(page, 'guardian-pending');
  await expect(region.getByText('Velinizin onayını bekliyoruz.')).toBeVisible();
  for (const name of ['Ölçüm', 'Kişiselleştirme']) {
    const option = region.getByRole('checkbox', { name });
    await expect(option).toBeDisabled();
    await expect(option).not.toBeChecked();
    await expect(option).toHaveAccessibleDescription(
      'Veliniz onay verene kadar bu seçenekler kapalı kalır.',
    );
  }
});
