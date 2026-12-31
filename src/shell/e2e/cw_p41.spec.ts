import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { SHARE_SAMPLE_IBAN } from '../../mocks/support-share';

/**
 * CW-P41: the shared screen state is masked at the source and written to the share channel.
 * The e2e build turns the setting on and uses the memory channel (`window.__cwScreenShare`).
 * No Hocuspocus server is contacted. The sample type has an IBAN, an identity number,
 * a field above permission level 0 and a field listed in `support_mask_fields`.
 */
test.describe.configure({ timeout: 120_000 });

const LIST = '/ornek/ornek-hesap';
const FORM = '/ornek/ornek-hesap/HESAP-0001';
/** The first load builds the shell chunk. On a busy machine it takes longer than 5 seconds. */
const FIRST_LOAD = { timeout: 30_000 };
const SECRETS = [SHARE_SAMPLE_IBAN, '10000000146', '98765', 'Örnek gizli not'];

interface ShareRecord {
  seq: number;
  list?: {
    filter: { field: string; value: string | null } | null;
    rows: { name: string | null; values: Record<string, unknown> }[];
    masked: string[];
  };
  record?: { draft: Record<string, unknown>; masked: string[] };
}

declare global {
  interface Window {
    __cwScreenShare?: {
      session: { request(): void; status(): string };
      channels: {
        records: ShareRecord[];
        closed: boolean;
        sendOperator(presence: { x: number; y: number; highlight?: string } | null): void;
      }[];
    };
  }
}

async function approveShare(page: Page) {
  await page.waitForFunction(() => window.__cwScreenShare !== undefined);
  await page.evaluate(() => window.__cwScreenShare?.session.request());
  const band = page.getByRole('region', { name: 'Destek oturumu' });
  await expect(band).toContainText('Destek ekibi ekranınızı görmek istiyor.');
  await band.getByRole('button', { name: 'Paylaşımı onayla' }).click();
  await expect(band).toContainText('Ekranınız destek ekibine açık.');
  // The band text is drawn once. The status region copy is not visible.
  await expect(page.getByText('Ekranınız destek ekibine açık.', { exact: false })).toHaveCount(2);
  const box = await page.locator('.share-vh').boundingBox();
  expect((box?.width ?? 0) <= 1 && (box?.height ?? 0) <= 1).toBe(true);
  return band;
}

const last = <K extends 'list' | 'record'>(list: ShareRecord[], key: K) =>
  [...list].reverse().find((r) => r[key]);

const records = (page: Page) =>
  page.evaluate(() => window.__cwScreenShare?.channels.at(-1)?.records ?? []);

async function chooseFilter(page: Page, label: string) {
  const tools = page.getByRole('group', { name: 'Liste araçları' });
  const toggle = tools.getByRole('button', { name: /^Süzgeç/ });
  if ((await toggle.count()) && (await toggle.isVisible())) {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  }
  const combo = page.getByRole('combobox', { name: /Durum/ });
  await page.locator('.collection-select').filter({ has: combo }).click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

test('CW-P41-A: formdaki IBAN değeri sahte kanalın kaydında yoktur', async ({ page }) => {
  await page.goto(FORM);
  await expect(page.getByRole('textbox', { name: /IBAN/ })).toHaveValue(
    SHARE_SAMPLE_IBAN,
    FIRST_LOAD,
  );
  await approveShare(page);
  await expect
    .poll(async () => last(await records(page), 'record')?.record?.draft['title'])
    .toBe('Örnek hesap 1');
  const shared = last(await records(page), 'record')?.record;
  expect(shared?.masked).toEqual(expect.arrayContaining(['iban', 'tc_kimlik_no', 'aylik_tutar']));
  const sent = JSON.stringify(await records(page));
  for (const secret of SECRETS) expect(sent).not.toContain(secret);
});

test('CW-P41-B: oturum bitince kanala yeni durum yazılmaz', async ({ page }) => {
  await page.goto(LIST);
  await expect(page.getByText('HESAP-0001').first()).toBeVisible(FIRST_LOAD);
  const band = await approveShare(page);
  await expect.poll(async () => (await records(page)).length).toBeGreaterThan(0);
  await band.getByRole('button', { name: 'Paylaşımı bitir' }).click();
  await expect(band).toContainText('Paylaşım bitti. Destek ekibi ekranınızı artık görmüyor.');
  await expect(band.getByRole('button', { name: 'Tamam' })).toBeFocused();
  expect(await page.evaluate(() => window.__cwScreenShare?.channels.at(-1)?.closed)).toBe(true);
  const count = (await records(page)).length;

  await chooseFilter(page, 'Kapalı');
  await expect(page.getByText('HESAP-0001')).toHaveCount(0);
  await page.evaluate(() => window.scrollBy(0, 200));
  expect((await records(page)).length).toBe(count);
});

test('CW-P41-C: süzgeç değişince kanala yeni süzgeç ve maskeli satır özeti gider', async ({
  page,
}) => {
  await page.goto(LIST);
  await expect(page.getByText('HESAP-0001').first()).toBeVisible(FIRST_LOAD);
  await approveShare(page);
  await chooseFilter(page, 'Kapalı');
  await expect
    .poll(async () => last(await records(page), 'list')?.list?.filter)
    .toEqual({ field: 'durum', value: 'Kapalı' });
  const list = last(await records(page), 'list')?.list;
  expect(list?.rows).toEqual([
    { name: 'HESAP-0003', values: { title: 'Örnek hesap 3', durum: 'Kapalı' } },
  ]);
  expect(list?.masked).toEqual(
    expect.arrayContaining(['iban', 'tc_kimlik_no', 'aylik_tutar', 'ozel_not']),
  );
  const sent = JSON.stringify(await records(page));
  for (const secret of SECRETS) expect(sent).not.toContain(secret);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`operatörün imleci ve vurgusu görünür (hareket tercihi: ${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto(FORM);
    await expect(page.getByRole('textbox', { name: /IBAN/ })).toBeVisible(FIRST_LOAD);
    await approveShare(page);
    await page.evaluate(() =>
      window.__cwScreenShare?.channels.at(-1)?.sendOperator({ x: 0.5, y: 0.5, highlight: 'title' }),
    );
    const cursor = page.getByRole('img', { name: 'Destek görevlisinin imleci' });
    await expect(cursor).toBeVisible();
    await expect(page.getByTestId('share-operator-highlight')).toBeVisible();
    const duration = await cursor.evaluate((node) => getComputedStyle(node).transitionDuration);
    if (reducedMotion === 'reduce')
      expect(duration.split(',').every((d) => parseFloat(d) === 0)).toBe(true);
    else expect(duration.split(',').some((d) => parseFloat(d) > 0)).toBe(true);
    // The operator layer never takes the customer's pointer.
    await page.getByRole('textbox', { name: /Başlık/ }).click();
    await expect(page.getByRole('textbox', { name: /Başlık/ })).toBeFocused();
  });
}

test('klavyeyle onay ve bitişte odak bantta kalır', async ({ page }) => {
  await page.goto(FORM);
  await expect(page.getByRole('textbox', { name: /IBAN/ })).toBeVisible(FIRST_LOAD);
  await page.waitForFunction(() => window.__cwScreenShare !== undefined);
  await page.evaluate(() => window.__cwScreenShare?.session.request());
  const band = page.getByRole('region', { name: 'Destek oturumu' });
  await band.getByRole('button', { name: 'Paylaşımı onayla' }).focus();
  await page.keyboard.press('Enter');
  await expect(band.getByRole('button', { name: 'Paylaşımı bitir' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(band.getByRole('button', { name: 'Tamam' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(band).toHaveCount(0);
  await expect(page.locator('#main')).toBeFocused();
  // The content is a focus target only while it holds the focus.
  await page.keyboard.press('Tab');
  await expect(page.locator('#main')).not.toHaveAttribute('tabindex');
  // The status region is for screen readers only. It is not drawn on the page.
  const hidden = await page.locator('.share-vh').boundingBox();
  expect((hidden?.width ?? 0) <= 1 && (hidden?.height ?? 0) <= 1).toBe(true);
  // On a wide screen the band does not make the page taller than the window.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
