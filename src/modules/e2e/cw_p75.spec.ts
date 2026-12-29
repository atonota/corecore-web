// CW-P75: saving an AI connection while the provider, account or form changes.
// The mock server holds the save until the test releases it. No real provider is called.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '@/mocks/scenarios';

const PATH = '/administration/ai-providers';
const SECRET_A = 'ornek-gizli-a';
const SECRET_B = 'ornek-gizli-b';

async function scenario(page: Page, name: string) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    name,
  ] as const);
}

/** Counts save requests that leave the page. */
function countSaves(page: Page) {
  const count = { value: 0 };
  page.on('request', (request) => {
    if (request.url().includes('save_connection')) count.value += 1;
  });
  return count;
}

/** Releases held saves. Retries until the save has reached the mock server. */
async function release(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const response = await fetch('/__mock/saglayici/birak', { method: 'POST' });
        return ((await response.json()) as { released: number }).released;
      }),
    )
    .toBeGreaterThan(0);
}

/** Picks an antd Select option with the keyboard only: focus, arrows and Enter. */
async function chooseByKeyboard(page: Page, label: string, option: string) {
  const input = page.getByLabel(label, { exact: true });
  await page.mouse.move(0, 0);
  await input.focus();
  await page.keyboard.press('ArrowDown');
  const item = page.locator('.ant-select-item-option', { hasText: option }).last();
  await expect(item).toBeVisible();
  const activeClass = /ant-select-item-option-active/;
  for (let step = 0; step < 10; step += 1) {
    const active = await input.getAttribute('aria-activedescendant');
    if (activeClass.test((await item.getAttribute('class')) ?? '')) break;
    await page.keyboard.press('ArrowDown');
    await expect(input).not.toHaveAttribute('aria-activedescendant', active ?? '');
  }
  await expect(item).toHaveClass(activeClass);
  await page.keyboard.press('Enter');
}

async function openDraft(page: Page, apiName: string, secret: string) {
  await page.getByRole('button', { name: 'API ekle' }).click();
  await chooseByKeyboard(page, 'Kategori', 'AI LLM');
  await chooseByKeyboard(page, 'Sağlayıcı', 'Anthropic');
  await page.getByLabel(/^Hesap adı/).fill('Ana hesap');
  await page.getByLabel(/^Bağlantı adı/).fill(apiName);
  await page.getByLabel(/^API anahtarı/).fill(secret);
}

async function submitWithKeyboard(page: Page) {
  // Shift+Tab and Tab turn keyboard mode on. Enter in the secret field submits the form.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel(/^API anahtarı/)).toBeFocused();
  await page.keyboard.press('Enter');
}

/** The focused control shows the underline indicator, never a surrounding ring. */
async function expectFocusIndicator(page: Page, target: Locator) {
  await expect(target).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
  const style = await target.evaluate((element) => {
    const computed = getComputedStyle(element);
    return { shadow: computed.boxShadow, outline: computed.outlineStyle };
  });
  expect(style.shadow).toMatch(/inset/);
  expect(style.outline).toBe('none');
}

/** No page overflow, Outfit first, readable sizes and no native select, also at 200% text. */
async function expectLayout(page: Page, label: string) {
  for (const scale of ['100%', '200%']) {
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = size === '100%' ? '' : size;
    }, scale);
    const metrics = await page.evaluate(() => {
      const root = document.querySelector('.module-page');
      const visible = root
        ? Array.from(root.querySelectorAll('p, label, button, dd, dt, h1, h2')).filter(
            (element) => element.getBoundingClientRect().width > 0,
          )
        : [];
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        font: root ? getComputedStyle(root).fontFamily : '',
        body: root ? Number.parseFloat(getComputedStyle(root).fontSize) : 0,
        small: visible.filter(
          (element) => Number.parseFloat(getComputedStyle(element).fontSize) < 14,
        ).length,
        nativeSelect: document.querySelectorAll('select').length,
      };
    });
    expect(metrics.overflow, `${label} ${scale}`).toBeLessThanOrEqual(0);
    expect(metrics.font.split(',')[0]).toMatch(/Outfit/);
    expect(metrics.body).toBeGreaterThanOrEqual(16);
    expect(metrics.small).toBe(0);
    expect(metrics.nativeSelect).toBe(0);
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
}

test('CW-P75-A: the draft is locked while saving and one write goes out', async ({
  page,
}, info) => {
  await scenario(page, 'saglayici-kayit-bekler');
  const saves = countSaves(page);
  await page.goto(PATH);
  await openDraft(page, 'Deneme A', SECRET_A);
  await submitWithKeyboard(page);

  const form = page.getByRole('region', { name: 'Yeni bağlantı' });
  const status = form.getByRole('status', { name: 'Kayıt durumu' });
  await expect(status).toContainText('Bağlantı kaydediliyor.');
  await expect(status.getByText('Anthropic', { exact: true })).toBeVisible();
  await expect(status.getByText('Ana hesap', { exact: true })).toBeVisible();
  // Arrow keys on the locked provider open nothing and change nothing.
  await page.getByLabel('Sağlayıcı', { exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Sağlayıcı', { exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(status.getByText('Anthropic', { exact: true })).toBeVisible();
  await expect(page.getByLabel(/^API anahtarı/)).toHaveAttribute('readonly', '');
  // A second Enter on the save button sends nothing.
  await page.getByRole('button', { name: /Kaydediliyor/ }).focus();
  await page.keyboard.press('Enter');
  await expectLayout(page, 'pending');
  await info.attach(`pending-${info.project.name}`, {
    body: await status.screenshot(),
    contentType: 'image/png',
  });
  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);

  await release(page);
  const saved = form.getByRole('status', { name: 'Kayıt sonucu' });
  await expect(saved.getByText('Bağlantı kaydedildi.')).toBeVisible();
  await expect(saved.getByText('Deneme A', { exact: true })).toBeVisible();
  await expect(form.getByText('Bağlantı henüz denenmedi.')).toBeVisible();
  expect(saves.value).toBe(1);
  expect(await page.content()).not.toContain(SECRET_A);
  await expectFocusIndicator(page, form.getByRole('button', { name: 'Bağlantıyı dene' }));
  await expectLayout(page, 'saved');
});

test('CW-P75-B: a late answer of the closed form does not touch the new draft', async ({
  page,
  browserName,
}) => {
  await scenario(page, 'saglayici-kayit-bekler');
  const saves = countSaves(page);
  await page.goto(PATH);
  await openDraft(page, 'Eski taslak', SECRET_A);
  await submitWithKeyboard(page);
  const form = page.getByRole('region', { name: 'Yeni bağlantı' });
  await expect(form.getByRole('status', { name: 'Kayıt durumu' })).toBeVisible();

  // The close button is reached with the keyboard; focus returns to "API ekle".
  const close = form.getByRole('button', { name: 'Formu kapat' });
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (let step = 0; step < 8; step += 1) {
    if (await close.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press(tab);
  }
  await expect(close).toBeFocused();
  await page.keyboard.press('Enter');
  await expectFocusIndicator(page, page.getByRole('button', { name: 'API ekle' }));

  await openDraft(page, 'Yeni taslak', SECRET_B);
  await release(page);
  const list = page.getByRole('list', { name: 'Bağlantılar' });
  await expect(list.getByText('Eski taslak')).toBeVisible();
  await expect(page.getByLabel(/^Bağlantı adı/)).toHaveValue('Yeni taslak');
  await expect(page.getByLabel(/^API anahtarı/)).toHaveValue(SECRET_B);
  await expect(page.getByText('Bağlantı kaydedildi.')).toHaveCount(0);
  expect(saves.value).toBe(1);
  await expectLayout(page, 'reopened');
});

test('CW-P75-C: an unknown outcome hides the secret and sends no second write', async ({
  page,
}) => {
  await scenario(page, 'saglayici-kayit-belirsiz');
  const saves = countSaves(page);
  await page.goto(PATH);
  await openDraft(page, 'Belirsiz', SECRET_A);
  await submitWithKeyboard(page);
  await release(page);
  const form = page.getByRole('region', { name: 'Yeni bağlantı' });
  const alert = form.getByRole('alert');
  await expect(alert).toContainText('İşlem sonucu bilinmiyor.');
  await expect(alert.getByText('Ana hesap', { exact: true })).toBeVisible();
  await expect(page.getByLabel(/^API anahtarı/)).toHaveValue('');
  // The list is read again; the record the server wrote is there.
  await expect(page.getByRole('list', { name: 'Bağlantılar' }).getByText('Belirsiz')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Bağlantıyı dene' })).toHaveCount(0);
  expect(saves.value).toBe(1);
  expect(await page.content()).not.toContain(SECRET_A);
  await expectLayout(page, 'unknown');
});
