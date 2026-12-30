// The hidden textarea that the text fields use to measure their height.
// The live server blocks inline style attributes, so the box was shown at the end of the page.
import { cspIsActive, cspViolations, servePanelCsp } from '../../../tests/setup/panel-csp';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const BOX = 'textarea[name="hiddenTextarea"]';

test.describe('ölçüm kutusu', () => {
  test.beforeEach(async ({ page }) => {
    await servePanelCsp(page);
  });

  test('CSP altında görünmez, yer kaplamaz ve odak almaz', async ({ page }) => {
    // The assistant page has a growing text field in both shells. The wide home page has none.
    await page.goto('/panel/ai');
    await expect(page.locator('#main .ant-sender textarea').first()).toBeVisible();
    const box = page.locator(BOX);
    await expect(box).toBeAttached();
    await expect(box).toBeHidden();
    const state = await box.evaluate((el: HTMLTextAreaElement) => {
      const before = document.documentElement.scrollHeight;
      el.focus();
      const focused = document.activeElement === el;
      el.style.setProperty('display', 'none', 'important');
      const extra = before - document.documentElement.scrollHeight;
      el.style.removeProperty('display');
      return { focused, extra };
    });
    expect(state).toEqual({ focused: false, extra: 0 });
    expect(await cspViolations(page)).toEqual([]);
    expect(await cspIsActive(page)).toBe(true);
  });

  test('metin alanı CSP altında yazılan satırlar kadar büyür', async ({ page }) => {
    await page.goto('/_demo/locale');
    const field = page.locator(`textarea:not([name="hiddenTextarea"])`).first();
    await expect(page.locator(BOX)).toBeAttached();
    // Height in rows of text. The field keeps at least three rows.
    const rows = () =>
      field.evaluate((el) => {
        const style = getComputedStyle(el);
        const edges = [
          'paddingTop',
          'paddingBottom',
          'borderTopWidth',
          'borderBottomWidth',
        ] as const;
        const text =
          el.getBoundingClientRect().height -
          edges.reduce((sum, edge) => sum + parseFloat(style[edge]), 0);
        return Math.round((text / parseFloat(style.lineHeight)) * 10) / 10;
      });
    await field.fill('');
    await expect.poll(rows).toBe(3);
    await field.fill(['bir', 'iki', 'üç', 'dört', 'beş'].join('\n'));
    await expect.poll(rows).toBe(5);
    await field.fill('');
    await expect.poll(rows).toBe(3);
    expect(await cspIsActive(page)).toBe(true);
  });
});
