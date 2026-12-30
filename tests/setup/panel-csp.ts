/**
 * Serves panel pages with the style and script part of the backend's /panel policy
 * (backend shell/headers.py, panel_csp). The preview server itself sends no policy.
 */
import type { Page } from '@playwright/test';

const NONCE = 'ornekNonce123';
const POLICY = `script-src 'self'; style-src 'self' 'nonce-${NONCE}'`;

/** Turns the policy on for the first page the test opens. Call it before `page.goto`. */
export async function servePanelCsp(page: Page): Promise<void> {
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const response = await route.fetch();
    const html = (await response.text()).replace(
      '<head>',
      `<head><meta property="csp-nonce" nonce="${NONCE}">`,
    );
    return route.fulfill({
      response,
      body: html,
      headers: { ...response.headers(), 'content-security-policy': POLICY },
    });
  });
  await page.addInitScript(() => {
    const list: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = list;
    document.addEventListener('securitypolicyviolation', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      list.push(
        `${event.violatedDirective} ${event.blockedURI} ${target?.getAttribute('name') ?? target?.tagName ?? ''}`,
      );
    });
  });
}

/**
 * True when the policy really blocks an inline style attribute on the open page.
 * The mock server's service worker answers later visits itself, so a test opens one page only.
 */
export function cspIsActive(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const probe = document.createElement('i');
    probe.setAttribute('style', 'position: fixed');
    document.body.append(probe);
    const blocked = getComputedStyle(probe).position !== 'fixed';
    probe.remove();
    return blocked;
  });
}

/** Everything the policy blocked on the open page so far. */
export function cspViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
}
