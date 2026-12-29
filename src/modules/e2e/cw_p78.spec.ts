import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { sampleProposal } from '../../mocks/fixtures';

test('review a middle proposal and reconcile a missing response', async ({ page }, info) => {
  await page.addInitScript(
    (rows) => {
      sessionStorage.setItem('atonota.mock-senaryo', 'rol-tenant-admin');
      const original = window.fetch;
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        const reply = (message: unknown) => Response.json({ message });
        if (url.pathname.endsWith('.list_proposals'))
          return reply({ proposals: rows, has_next_page: false });
        if (url.pathname.endsWith('.get_proposal'))
          return reply(rows.find((row) => row.proposal_id === url.searchParams.get('proposal_id')));
        if (url.pathname.endsWith('.approve_proposal')) {
          const body = (await new Request(input, init).json()) as {
            proposal_id: string;
            digest: string;
          };
          const row = rows.find((item) => item.proposal_id === body.proposal_id);
          if (!row || row.digest !== body.digest) return Response.error();
          row.status = 'consumed';
          row.result = 'succeeded';
          sessionStorage.setItem('writes', String(Number(sessionStorage.getItem('writes')) + 1));
          throw new TypeError('Connection lost');
        }
        return original(input, init);
      };
    },
    Array.from({ length: 20 }, (_, i) =>
      sampleProposal({ proposal_id: 'sample-' + i, expires_at: '2099-01-01T00:00:00Z' }),
    ),
  );
  await page.goto('/ai-operations');
  const buttons = page.getByRole('button', { name: 'İncele', exact: true });
  const trigger = buttons.nth(10);
  await buttons.nth(9).focus();
  await page.keyboard.press('Tab');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  const review = page.getByRole('region', { name: 'İncele', exact: true });
  const close = review.getByRole('button', { name: 'İncelemeyi kapat' });
  await expect(close).toBeFocused();
  await expect(close).toBeInViewport();
  await expect(review.getByText('sample-10')).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowDown');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(close).toBeFocused();
  await expect(close).toHaveCSS('box-shadow', /inset/);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(review.getByRole('checkbox')).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.module-review').analyze()).violations).toEqual(
    [],
  );
  const typography = await review
    .locator('dd')
    .first()
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return { size: parseFloat(style.fontSize), font: style.fontFamily.split(',')[0] };
    });
  expect(typography.size).toBeGreaterThanOrEqual(16);
  expect(typography.font).toContain('Outfit');
  for (const scale of [1, 2]) {
    if (scale === 2)
      await review.evaluate((root) => {
        const elements = Array.from(root.querySelectorAll<HTMLElement>('*'));
        const sizes = elements.map((node) => parseFloat(getComputedStyle(node).fontSize));
        elements.forEach((node, i) => (node.style.fontSize = String((sizes[i] ?? 0) * 2) + 'px'));
      });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    expect(await review.evaluate((root) => root.scrollWidth <= root.clientWidth)).toBe(true);
    const path = info.outputPath('review-' + scale + '.png');
    await page.screenshot({ path });
    await info.attach('review-' + scale, { path, contentType: 'image/png' });
  }
  await review.getByRole('checkbox').check();
  await review.getByRole('button', { name: 'Onayla ve uygula' }).click();
  await expect(review.getByText('Sunucu işlemin tamamlandığını doğruladı.')).toBeVisible();
  await expect(review.getByRole('checkbox')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('writes'))).toBe('1');
  await close.click();
  await expect(trigger).toBeFocused();
});
