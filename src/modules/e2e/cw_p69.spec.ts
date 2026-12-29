import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';

// CW-P69 (G-98): the invitation preview always matches the current recipient and form.
// The mock server holds the preview of two sample addresses until the test releases it.
const PATH = '/administration';
const HELD = 'bekleyen.onizleme@example.test';
const HELD_FAILING = 'bekleyen.hata@example.test';
const B = 'yeni.alici@example.test';
const UNAVAILABLE = 'Davet hizmeti şu an çalışmıyor. Daha sonra yeniden deneyin.';

async function openInvite(page: Page) {
  await page.goto(PATH);
  await expect(page.getByRole('heading', { name: 'Yönetim', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Davet et', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kullanıcı davet edin' })).toBeVisible();
}

/** Releases the held previews, then waits two frames so React shows the late answer. */
async function releasePreviews(page: Page) {
  // The held request may reach the mock server a little after the click, so the test asks again.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const response = await fetch('/__mock/davet/birak', { method: 'POST' });
        return ((await response.json()) as { released: number }).released;
      }),
    )
    .toBeGreaterThan(0);
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

/** Counts invitation writes and keeps their bodies. Previews are `dry_run: true`. */
function trackSends(page: Page) {
  const sends: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (!request.url().endsWith('.identity.invite_user') || request.method() !== 'POST') return;
    const body = request.postDataJSON() as Record<string, unknown> | null;
    if (body?.['dry_run'] === false) sends.push(body);
  });
  return sends;
}

async function layout(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('.module-page') ?? document.body;
    const sizes = Array.from(root.querySelectorAll('p, h3, label, button, li, input'))
      .filter((element) => element.getBoundingClientRect().width > 0 && element.textContent)
      .map((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      font: getComputedStyle(root).fontFamily,
      smallest: Math.min(...sizes),
      nativeSelects: document.querySelectorAll('select').length,
    };
  });
}

test('CW-P69-A and C: a late preview of A does not open the send; B is sent with its own digest', async ({
  page,
}, testInfo) => {
  const sends = trackSends(page);
  await openInvite(page);
  const email = page.getByLabel(/^E-posta/);
  await email.fill(HELD);
  await page.getByRole('button', { name: 'Daveti gönder' }).click();
  await email.fill(B);
  await releasePreviews(page);

  // CW-P69-A: the answer for A arrives after the edit. The send stays closed and B stays.
  await expect(page.getByRole('button', { name: 'Onayla ve gönder' })).toHaveCount(0);
  await expect(page.getByText('Davet şu işlemleri yapacak:')).toHaveCount(0);
  await expect(email).toHaveValue(B);

  // CW-P69-C: the preview of B names B. One write goes with the data of B.
  await page.getByLabel('Ad', { exact: true }).fill('Örnek');
  await page.getByRole('button', { name: 'Daveti gönder' }).click();
  await expect(page.getByText(`Davet ${B} adresine gider.`)).toBeVisible();
  await expect(page.getByText('Ad soyad: Örnek')).toBeVisible();
  await expect(page.getByText(HELD)).toHaveCount(0);

  const shape = await layout(page);
  expect(shape.overflow).toBeLessThanOrEqual(0);
  expect(shape.font).toMatch(/^"?Outfit/);
  expect(shape.smallest).toBeGreaterThanOrEqual(14);
  expect(shape.nativeSelects).toBe(0);
  await testInfo.attach('cw-p69-confirmation', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  // Keyboard: Tab reaches the confirm button with the bottom line, Shift+Tab goes back.
  // The pronunciation field (CW-P18) is the last field of the form.
  const last = page.getByLabel('Okunuş');
  const confirm = page.getByRole('button', { name: 'Onayla ve gönder' });
  await last.focus();
  await page.keyboard.press('Tab');
  await expect(confirm).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.dataset['focusMode'])).toBe('keyboard');
  const focus = await confirm.evaluate((element) => {
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(focus.outline).toBe('none');
  expect(focus.shadow).toContain('inset');
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');

  await expect(page.getByText('Davet gönderildi.')).toBeVisible();
  expect(sends).toHaveLength(1);
  expect(sends[0]?.['email']).toBe(B);
  expect(sends[0]?.['first_name']).toBe('Örnek');
  // The mock server refuses a digest of another input, so the success also proves the digest.
  expect(typeof sends[0]?.['preview_digest']).toBe('string');
});

test('CW-P69-B a late error of the old name does not show, and the preview runs again', async ({
  page,
}) => {
  await openInvite(page);
  await page.getByLabel(/^E-posta/).fill(HELD_FAILING);
  const first = page.getByLabel('Ad', { exact: true });
  await first.fill('Eski');
  await page.getByRole('button', { name: 'Daveti gönder' }).click();
  await first.fill('Yeni');
  await releasePreviews(page);
  await expect(page.getByText(UNAVAILABLE)).toHaveCount(0);
  await expect(first).toHaveValue('Yeni');

  // The current form can ask again. This answer belongs to it, so its error shows.
  await page.getByRole('button', { name: 'Daveti gönder' }).click();
  await releasePreviews(page);
  await expect(page.getByRole('alert').filter({ hasText: UNAVAILABLE })).toBeVisible();

  // The next edit removes the error at once.
  await first.fill('Yeni Kişi');
  await expect(page.getByText(UNAVAILABLE)).toHaveCount(0);
});

test('CW-P69 the confirmation keeps the page in place at 200% text size', async ({ page }) => {
  await openInvite(page);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.getByLabel(/^E-posta/).fill(B);
  await page.getByRole('button', { name: 'Daveti gönder' }).click();
  await expect(page.getByText(`Davet ${B} adresine gider.`)).toBeVisible();
  const shape = await layout(page);
  expect(shape.overflow).toBeLessThanOrEqual(0);
});
