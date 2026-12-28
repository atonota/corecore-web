/**
 * A language's text chunk does not arrive. The user sees a message and can recover.
 * A small proxy sits in front of the test server and cuts the connection for one chunk.
 * `page.route` cannot do this: in WebKit the mock server's worker hides the request.
 */
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Page } from '@playwright/test';

import { expect, test as base } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

interface ChunkServer {
  origin: string;
  /** Cuts the connection for this language's chunk. `undefined` repairs it. */
  cut: (chunk: 'tr' | 'en-GB' | 'base-en-GB' | undefined) => void;
  /** Number of connections cut so far. */
  cuts: () => number;
}

const test = base.extend<{ chunkServer: ChunkServer }>({
  chunkServer: async ({ baseURL }, provide) => {
    let chunk: string | undefined;
    let cuts = 0;
    const server = createServer((req, res) => {
      if (chunk && req.url?.startsWith(`/assets/${chunk}-`) && req.url.endsWith('.js')) {
        cuts += 1;
        req.socket.destroy();
        return;
      }
      const upstream = request(
        new URL(req.url ?? '/', baseURL),
        { method: req.method, headers: req.headers },
        (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(res);
        },
      );
      upstream.on('error', () => res.destroy());
      req.pipe(upstream);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await provide({
      origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      cut: (next) => {
        chunk = next;
      },
      cuts: () => cuts,
    });
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  },
});

const useScenario = (page: Page, name: string) =>
  page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    name,
  ] as const);

for (const { name, scenario, chunk, message, retry, opened } of [
  {
    name: 'oturum açıkken',
    scenario: undefined,
    chunk: 'tr',
    message: 'Panelin metinleri yüklenemedi.',
    retry: 'Yeniden dene',
    opened: 'AI Studio',
  },
  {
    name: 'İngilizce profille oturum açıkken',
    scenario: 'dil-en',
    chunk: 'en-GB',
    message: 'The panel text did not load.',
    retry: 'Try again',
    opened: 'AI Studio',
  },
  {
    name: 'oturum kapalıyken',
    scenario: 'oturum-kapali',
    chunk: 'base-en-GB',
    message: 'Panelin metinleri yüklenemedi.',
    retry: 'Yeniden dene',
    opened: 'Oturum açın',
  },
] as const) {
  test(`${name} ilk dil dosyası inmezse yeniden deneme paneli açar`, async ({
    page,
    chunkServer,
  }) => {
    if (scenario) await useScenario(page, scenario);
    chunkServer.cut(chunk);
    await page.goto(`${chunkServer.origin}/panel/ai`);
    const alert = page.getByRole('alert').filter({ hasText: message });
    await expect(alert).toBeVisible();
    const button = page.getByRole('button', { name: retry });
    await expect(button).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    // The chunk is still missing: the page reloads and the message comes back.
    const before = chunkServer.cuts();
    const reloaded = page.waitForEvent('load');
    await button.click();
    await reloaded;
    await expect(alert).toBeVisible();
    expect(chunkServer.cuts()).toBeGreaterThan(before);

    chunkServer.cut(undefined);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: opened })).toBeVisible();
    await expect(alert).toHaveCount(0);
  });
}

test('panel açıkken yeni dil inmezse hata görünür, aynı dil yeniden seçilince ekran değişir', async ({
  page,
  chunkServer,
}) => {
  const size = page.viewportSize();
  const compact = !!size && (size.width <= 767 || size.height <= 499);
  const chooseEnglish = async () => {
    await page.locator('.shell-lang .ant-select-selector').click();
    await page.locator('.ant-select-item-option', { hasText: 'English (UK)' }).click();
  };
  chunkServer.cut('en-GB');
  await page.goto(`${chunkServer.origin}/_demo/dil`);
  await page.getByRole('textbox', { name: 'Taslak' }).fill('İlk satır');
  if (compact) await page.getByRole('button', { name: 'Menüyü aç' }).click();

  await chooseEnglish();
  const error = page.locator('.shell-lang').getByRole('alert');
  await expect(error).toContainText('Yeni dil yüklenemedi.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
  await expect(page.getByRole('combobox', { name: 'Dil' })).toBeEnabled();

  chunkServer.cut(undefined);
  await chooseEnglish();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  await expect(error).toHaveCount(0);
  if (compact) await page.keyboard.press('Escape');
  // The page was not reloaded, so the draft is still there. Its label is English now.
  await expect(page.getByRole('textbox', { name: 'Draft' })).toHaveValue('İlk satır');
});
