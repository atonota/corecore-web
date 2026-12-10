import { expect, test } from '../setup/playwright-fixtures';

import { XSS_PAYLOADS } from '../../src/components/safe-html/xss-payloads';

/**
 * G-145 (AJA-6875): the XSS payload set runs in a real browser.
 * The demo page renders every payload through `SafeHtml` and the whole set in `PrintPreview`.
 * A payload that runs calls `__xssProbe` or opens a dialog. Neither may happen.
 */
const DEMO = '/_demo/xss';

test.describe('XSS yük seti', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const hits: string[] = [];
      const target = window as unknown as { __xssHits: string[]; __xssProbe: (id: string) => void };
      target.__xssHits = hits;
      target.__xssProbe = (id: string) => {
        hits.push(id);
      };
    });
  });

  test('hiçbir yük kod çalıştırmaz, yazdırma önizlemesi kısıtlı çerçevededir', async ({ page }) => {
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page.goto(DEMO);

    const list = page.getByRole('list', { name: 'XSS yükleri' });
    await expect(list.getByRole('listitem')).toHaveCount(XSS_PAYLOADS.length);

    // Give event handlers (onerror, onload, ontoggle, onfocus) time to fire.
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    await page.waitForTimeout(500);

    const output = page.getByTestId('xss-output');
    await expect(
      output.locator('script, iframe, object, embed, form, svg, math, style, base, meta, link'),
    ).toHaveCount(0);
    expect(
      await output.evaluate((root) =>
        Array.from(root.querySelectorAll('*')).flatMap((el) =>
          Array.from(el.attributes)
            .map((attr) => attr.name)
            .filter((name) => name.startsWith('on')),
        ),
      ),
    ).toEqual([]);

    const frame = page.getByTitle('Yazdırma önizlemesi');
    await expect(frame).toHaveAttribute('sandbox', '');
    const inner = page.frameLocator('iframe[title="Yazdırma önizlemesi"]');
    await expect(inner.locator('li').first()).toBeAttached();
    await expect(inner.locator('script, iframe, object, embed, form, svg, base, meta')).toHaveCount(
      0,
    );

    expect(
      await page.evaluate(() => (window as unknown as { __xssHits: string[] }).__xssHits),
    ).toEqual([]);
    expect(dialogs).toEqual([]);

    // Control: the probe itself works, so an empty list above is real evidence.
    await page.evaluate(() =>
      (window as unknown as { __xssProbe: (id: string) => void }).__xssProbe('kontrol'),
    );
    expect(
      await page.evaluate(() => (window as unknown as { __xssHits: string[] }).__xssHits),
    ).toEqual(['kontrol']);
  });
});
