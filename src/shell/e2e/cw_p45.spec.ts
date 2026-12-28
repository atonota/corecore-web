import { expect, test } from '../../../tests/setup/playwright-fixtures';

test('notification settings stay off without a subscription service', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('panel-push.js')) requests.push(request.url());
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: {
        permission: 'default',
        requestPermission: () => {
          document.documentElement.dataset.prompted = 'yes';
          return Promise.resolve('granted');
        },
      },
    });
  });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Bildirim ayarları' });
  await button.click();
  const toggle = page.getByRole('switch', { name: 'Anlık bildirim' });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(toggle).toBeDisabled();
  await expect(
    page
      .getByRole('dialog')
      .getByRole('status')
      .filter({ hasText: /bildirim|ana ekrana/i }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(
    await page
      .getByText('Anlık bildirim', { exact: true })
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  expect(await page.locator('html').getAttribute('data-prompted')).toBeNull();
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistrations()).some((r) =>
        r.active?.scriptURL.includes('panel-push.js'),
      ),
    ),
  ).toBe(false);
});

for (const retry of [false, true]) {
  test(`opt-in and opt-out preserve the mock worker (retry: ${retry})`, async ({ page }) => {
    await page.addInitScript((failFirst) => {
      Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
      const events: string[] = [];
      const log = (value: string) => {
        events.push(value);
        document.documentElement.dataset.pushEvents = events.join(',');
      };
      Object.defineProperty(window, 'Notification', {
        configurable: true,
        value: {
          permission: 'default',
          requestPermission: async () => {
            log('prompt');
            return 'granted';
          },
        },
      });
      Object.defineProperty(window, 'PushManager', { configurable: true, value: Object });
      Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', {
        configurable: true,
        value: {
          subscribe: async () => ({
            unsubscribe: async () => {
              log('unsubscribe');
              return true;
            },
          }),
        },
      });
      Object.assign(window, {
        testPush: {
          applicationServerKey: 'test',
          save: async () => log('save'),
          remove: async () => {
            log('remove');
            if (failFirst && events.filter((event) => event === 'remove').length === 1)
              throw new Error('Offline');
          },
        },
      });
    }, retry);
    await page.goto('/src/shell/harness/?yol=/');
    await page.getByRole('button', { name: /Notification settings|Bildirim ayarları/ }).click();
    const toggle = page.getByRole('switch', { name: /Push notifications|Anlık bildirim/ });
    const scopes = () =>
      page.evaluate(async () =>
        (await navigator.serviceWorker.getRegistrations())
          .map((r) => new URL(r.scope).pathname)
          .sort(),
      );
    await expect(toggle).toBeEnabled();
    expect(await scopes()).toEqual(['/']);
    await toggle.click();
    await expect(toggle).toBeChecked();
    expect(await scopes()).toEqual(['/', '/panel-push/']);
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(page.locator('html')).toHaveAttribute(
      'data-push-events',
      'prompt,save,remove,unsubscribe',
    );
    await expect.poll(scopes).toEqual(['/']);
    if (retry) {
      await expect(toggle).toBeDisabled();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /Notification settings|Bildirim ayarları/ }).click();
      await page.getByRole('button', { name: /Retry removal|Silmeyi yeniden dene/ }).click();
      await expect(toggle).toBeEnabled();
      await expect(toggle).not.toBeChecked();
      await expect(page.locator('html')).toHaveAttribute(
        'data-push-events',
        'prompt,save,remove,unsubscribe,remove',
      );
    }
  });
}
