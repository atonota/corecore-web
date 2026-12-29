/**
 * A request without an answer ends after the time limit, so the screen offers a way on.
 * Real time is used on purpose: WebKit kept such a request open, and a mocked clock would hide it.
 */
import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

test('yanıt gelmeyen istek süre sınırında biter, yeniden deneme çıkar', async ({ page }) => {
  test.skip(page.viewportSize()?.width !== 320, 'her tarayıcı motorunda bir kez yeter');
  test.setTimeout(120_000);
  await page.addInitScript(
    (key) => sessionStorage.setItem(key, 'erisim-bekliyor'),
    MOCK_SCENARIO_KEY,
  );
  await page.goto('/');
  const main = page.getByRole('main');
  const waiting = main.getByRole('status').filter({ hasText: 'denetleniyor' });
  await expect(waiting).toBeVisible({ timeout: 30_000 });
  await expect(main.getByRole('button', { name: 'Yeniden dene' })).toBeVisible({ timeout: 60_000 });
  await expect(waiting).toHaveCount(0);
});
