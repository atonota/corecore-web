// CW-P26: density profile as a user setting, with the server's regional suggestion.
// The user picks the profile on the settings page. Without a choice the boot data's `density_hint` applies.
// The fake server sends the suggestion in the `yogunluk-oneri-siki` scenario (`src/mocks/scenarios.ts`).
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;
const LABEL = 'Ekran yoğunluğu';

async function openList(page: Page) {
  await page.goto(LIST);
  // The collection chunk and its data can be slow on a busy machine. The wait is longer than the default.
  await expect(page.locator('.collection-card, .collection-table tbody tr').nth(1)).toBeVisible({
    timeout: 20_000,
  });
}

/** Opens the settings page and waits for the density field. The page chunk can be slow on a busy machine. */
async function openSettings(page: Page) {
  await page.goto('/settings');
  await expect(page.getByLabel(LABEL, { exact: true })).toBeVisible({ timeout: 20_000 });
}

/** Picks an option of the branded antd Select with the keyboard: focus, arrows and Enter. */
async function chooseDensity(page: Page, option: string) {
  const input = page.getByLabel(LABEL, { exact: true });
  await expect(input).toBeVisible();
  await input.focus();
  await page.keyboard.press('ArrowDown');
  const item = page.locator('.ant-select-item-option', { hasText: option }).last();
  await expect(item).toBeVisible();
  // Move down one option at a time. Each press waits until the active option changes,
  // so a slow machine does not skip past the wanted option.
  const active = page.locator('.ant-select-item-option-active');
  await expect(active).toHaveCount(1);
  // A key pressed while the list is still opening can be lost. Wait until the opening motion ends.
  await expect(
    page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'),
  ).not.toHaveClass(/-(enter|appear)/);
  for (let step = 0; step < 5; step += 1) {
    const current = (await active.textContent()) ?? '';
    if (current === option) break;
    await page.keyboard.press('ArrowDown');
    await expect(active).not.toHaveText(current, { timeout: 10_000 });
  }
  await expect(item).toHaveClass(/ant-select-item-option-active/);
  await page.keyboard.press('Enter');
  const select = page.locator('.ant-select', { has: input });
  await expect(select.locator('.ant-select-selection-item')).toHaveText(option);
  await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
    0,
  );
}

/** Distance between the tops of the first two rows, and the collection layout. */
async function rowStep(page: Page) {
  return page.evaluate(() => {
    const rows = [
      ...document.querySelectorAll<HTMLElement>('.collection-card, .collection-table tbody tr'),
    ].filter((el) => el.getBoundingClientRect().height > 0);
    const [first, second] = rows;
    if (!first || !second) throw new Error('Koleksiyonda iki satır yok.');
    const collection = document.querySelector<HTMLElement>('.collection');
    return {
      step: second.getBoundingClientRect().top - first.getBoundingClientRect().top,
      height: first.getBoundingClientRect().height,
      table: first.tagName === 'TR',
      coarse: matchMedia('(any-pointer: coarse)').matches,
      layout: collection?.dataset['layout'] ?? '',
    };
  });
}

// Each test opens several pages. On a busy machine the default 30 seconds is not enough.
test.describe.configure({ timeout: 90_000 });

const rootVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

test('CW-P26-A: kullanıcı Sıkı profili seçince satır arası boşluk azalır, --hit-target değişmez', async ({
  page,
}) => {
  await openList(page);
  const before = await rowStep(page);
  const hitBefore = await rootVar(page, '--hit-target');
  expect(hitBefore).not.toBe('');

  await openSettings(page);
  await expect(page.getByRole('heading', { name: 'Genel ayarlar', level: 1 })).toBeVisible();
  await chooseDensity(page, 'Sıkı');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  // The choice is kept. It survives a page load.
  await openList(page);
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  const after = await rowStep(page);

  expect(await rootVar(page, '--hit-target')).toBe(hitBefore);
  if (after.table && after.coarse) {
    // A table row on a touch screen is the touch target. Its height does not shrink.
    expect(after.step).toBe(before.step);
    expect(after.height).toBeGreaterThanOrEqual(Number.parseFloat(hitBefore));
  } else {
    expect(after.step).toBeLessThan(before.step);
  }

  // The user can go back to the comfortable profile.
  await openSettings(page);
  await chooseDensity(page, 'Rahat');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'comfortable');
});

test('CW-P26-B: sunucu compact önerir ve kullanıcı seçim yapmazsa Sıkı profil açılır', async ({
  page,
}) => {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'yogunluk-oneri-siki',
  ] as const);
  await openList(page);
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  expect(await rootVar(page, '--space-sm')).toBe('8px');

  await openSettings(page);
  const select = page.locator('.ant-select', { has: page.getByLabel(LABEL, { exact: true }) });
  await expect(select).toContainText('Önerilen (Sıkı)');
});

test('CW-P26-C: Sıkı profil 320 CSS px genişlikte açılınca en küçük metin 14 CSS px olur', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('atonota.density', 'compact'));
  const smallest = () =>
    page.evaluate(() => {
      let min = Number.POSITIVE_INFINITY;
      let where = '';
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        if (!el || !node.textContent?.trim()) continue;
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (rect.width <= 1 || rect.height <= 1 || style.visibility === 'hidden') continue;
        const size = Number.parseFloat(style.fontSize);
        if (size < min) {
          min = size;
          where = `${el.tagName}.${el.className}: ${node.textContent.trim().slice(0, 30)}`;
        }
      }
      return { min, where };
    });

  await openList(page);
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  const list = await smallest();
  expect(list.min, list.where).toBeGreaterThanOrEqual(14);

  await openSettings(page);
  const input = page.getByLabel(LABEL, { exact: true });
  await input.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.ant-select-item-option').first()).toBeVisible();
  const settings = await smallest();
  expect(settings.min, settings.where).toBeGreaterThanOrEqual(14);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('hesap sayfası: kiracı ayarı izni olmayan kullanıcı da yoğunluğu seçebilir', async ({
  page,
}) => {
  // "/account" is open to every user. "/settings" needs the PLT Tenant Settings permission.
  await page.goto('/account');
  await expect(page.getByLabel(LABEL, { exact: true })).toBeVisible({ timeout: 20_000 });
  await chooseDensity(page, 'Sıkı');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
});
