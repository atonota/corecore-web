import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';

/**
 * CW-P9: the `-u-` keywords of the language tag are a separate format axis.
 * The content language is a separate axis from the UI language.
 * The demo page `/_demo/locale` reads `tag` (`language_tag`) and `content` from the query string.
 * Chromium and WebKit run this file. Firefox is not run.
 */

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('locale format preferences', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('CW-P9-A: en-GB-u-hc-h12 writes the time as "10:30 pm"', async ({ page }) => {
    await page.goto('/_demo/locale?region=CH&tz=UTC&tag=en-GB-u-hc-h12');
    await expect(page.getByRole('status', { name: 'Closing time' })).toHaveText(/^10:30\spm$/);
    await expect(page.getByRole('status', { name: 'Format locale' })).toHaveText(/^en-GB$/);
  });

  test('the tag field applies hc and fw without changing the language', async ({
    page,
  }, testInfo) => {
    await page.goto('/_demo/locale?region=CH&tz=UTC');
    await expect(page.getByRole('status', { name: 'Closing time' })).toHaveText(/^22:30$/);
    const tag = page.getByRole('textbox', { name: 'Language tag' });
    await tag.fill('en-GB-u-hc-h12-fw-sun');
    await page.getByRole('button', { name: 'Apply tag' }).click();
    await expect(page.getByRole('status', { name: 'Closing time' })).toHaveText(/^10:30\spm$/);
    await expect(page.getByRole('status', { name: 'First day of the week' })).toHaveText('Sunday');
    await tag.fill('en-GB-u-hc-h23-fw-mon');
    await tag.press('Enter');
    await expect(page.getByRole('status', { name: 'Closing time' })).toHaveText(/^22:30$/);
    await expect(page.getByRole('status', { name: 'First day of the week' })).toHaveText('Monday');
    await expect(page.getByRole('status', { name: 'Format locale' })).toHaveText(/^en-GB$/);
    await noHorizontalOverflow(page);
    await testInfo.attach('locale-preferences', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  });

  test('CW-P9-B: -u-ca-islamic shows the Hijri date', async ({ page }) => {
    await page.goto('/_demo/locale?region=CH&tz=UTC&tag=en-GB-u-ca-islamic');
    const due = page.getByRole('status', { name: 'Due day' });
    await expect(due).toContainText('1448');
    await expect(due).not.toContainText('2026');
  });

  test('CW-P9-C: UI en-GB and content de puts lang="de" on the record text', async ({ page }) => {
    await page.goto('/_demo/locale?region=CH&tag=en-GB&content=de');
    // The demo section carries the UI language. The record text inside it carries the content language.
    const note = page.locator('[lang="en-GB"]').getByText('Lieferung bis Freitag');
    await expect(note).toHaveAttribute('lang', 'de');
    await page.goto('/_demo/locale?region=CH&tag=en-GB');
    await expect(page.getByText('Lieferung bis Freitag')).not.toHaveAttribute('lang', /.+/);
  });
});
