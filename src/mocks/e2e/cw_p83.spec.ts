import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { SAMPLE_CSRF_TOKEN } from '../fixtures';

/**
 * CW-P83 part 3: the browser mock server serves the approval scenarios that `npm run dev:e2e`
 * uses. The requests run inside the page, so the service worker answers them.
 */
const LIST = '/api/method/platform_core.pending_approvals.list_pending_approvals';
const APPLY = '/api/method/frappe.model.workflow.apply_workflow';

async function open(page: Page, scenario?: string): Promise<void> {
  if (scenario) {
    await page.addInitScript(
      (name) => sessionStorage.setItem('atonota.mock-senaryo', name),
      scenario,
    );
  }
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

const listNames = (page: Page) =>
  page.evaluate(async (path) => {
    const body = (await (await fetch(path)).json()) as {
      message: { approvals: { module: string; reference_name: string }[]; next_cursor: null };
    };
    return body.message.approvals.map((item) => `${item.module}:${item.reference_name}`);
  }, LIST);

const apply = (page: Page, name: string, doctype: string) =>
  page.evaluate(
    async ({ path, token, doc }) =>
      (
        await fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': token },
          body: JSON.stringify({ doc, action: 'Approve' }),
        })
      ).status,
    { path: APPLY, token: SAMPLE_CSRF_TOKEN, doc: { doctype, name } },
  );

test.describe('sahte onay sunucusu (CW-P83)', () => {
  test('iki modülden bekleyen onay gelir; onaylanan iş listeden çıkar', async ({ page }) => {
    await open(page);
    expect(await listNames(page)).toEqual(['HR:HR-EXP-2026-00003', 'HR:HR-LAP-2026-00014']);
    expect(await apply(page, 'HR-LAP-2026-00014', 'Leave Application')).toBe(200);
    expect(await listNames(page)).toEqual(['HR:HR-EXP-2026-00003', 'Accounts:ACC-PINV-2026-00021']);
  });

  test('başkasının onayladığı iş 417 alır ve sonraki listede yoktur', async ({ page }) => {
    await open(page);
    expect(await apply(page, 'HR-EXP-2026-00003', 'Expense Claim')).toBe(417);
    expect(await listNames(page)).not.toContain('HR:HR-EXP-2026-00003');
  });

  test('onay-yok senaryosunda liste boştur', async ({ page }) => {
    await open(page, 'onay-yok');
    expect(await listNames(page)).toEqual([]);
  });
});
