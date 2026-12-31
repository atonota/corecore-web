// CW-P157 (VIEW-20): the panel coverage page in the browser against the mock server.
// Each Playwright project gives its own viewport: 320 px first, then 390 px, tablet and desktop.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

async function useScenario(page: Page, scenario: string) {
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    scenario,
  ] as const);
}

async function layout(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('.module-page');
    const small = root
      ? Array.from(root.querySelectorAll('h1, h2, p, strong, li div, button'))
          .filter((el) => el.getBoundingClientRect().width > 0 && el.textContent?.trim())
          .filter((el) => Number.parseFloat(getComputedStyle(el).fontSize) < 14)
          .map((el) => el.textContent?.trim().slice(0, 30))
      : ['no page'];
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small,
    };
  });
}

test('CW-P157: coverage matrices keep core and packages apart', async ({ page, browserName }) => {
  await useScenario(page, 'moduller-acik');
  await page.goto('/administration/coverage');
  await expect(page.getByRole('heading', { level: 1, name: 'Panel kapsamı' })).toBeVisible({
    timeout: 30_000,
  });
  const gaps = page.getByRole('list', { name: 'Karşılığı olmayan yollar' });
  await expect(gaps.getByText('İşlem 1')).toBeVisible();
  await expect(gaps.getByText('Not özeti')).toBeVisible();
  const external = page.getByRole('list', { name: 'Dış paketler' });
  await expect(external.getByRole('listitem').filter({ hasText: 'Notlar' })).toContainText(
    'Kapsanıyor',
  );
  for (const list of [gaps, external]) {
    await expect(list).not.toContainText(/notes|tasks|platform_core/);
    await expect(list.getByRole('listitem').filter({ hasText: 'Not özeti' })).toContainText(
      'Dış paket 1',
    );
  }
  for (const name of ['Dış paket 2', 'Dış paket 3']) {
    await expect(external.getByRole('listitem').filter({ hasText: name })).toContainText('Kapalı');
  }
  // The sample core has no menu row. Its only path is a workspace that the panel cannot open.
  const workspaces = page.getByRole('list', { name: 'Çekirdek' }).getByRole('listitem');
  await expect(workspaces).toHaveCount(1);
  await expect(workspaces).toContainText('Örnek Çalışma Alanı');
  await expect(workspaces).toContainText('Karşılığı yok');

  const measured = await layout(page);
  expect(measured.overflow).toBeLessThanOrEqual(0);
  expect(measured.small).toEqual([]);

  // macOS'ta WebKit, düğmelere Option ve Tab tuşlarıyla gider.
  const optionTab = browserName === 'webkit' && process.platform === 'darwin';
  const refresh = page.getByRole('button', { name: 'Yeniden ölç' });
  await refresh.focus();
  await page.keyboard.press(optionTab ? 'Alt+Shift+Tab' : 'Shift+Tab');
  await expect(refresh).not.toBeFocused();
  await page.keyboard.press(optionTab ? 'Alt+Tab' : 'Tab');
  await expect(refresh).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
  await expect(refresh).toHaveCSS('box-shadow', /inset/);
  await expect(refresh).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Ölçüm yenilendi.')).toBeVisible();
  await expect(refresh).toBeFocused();
  await expect(gaps.getByText('İşlem 1')).toBeVisible();

  const axe = await new AxeBuilder({ page }).include('.module-page').analyze();
  expect(axe.violations).toEqual([]);
  await test.info().attach('cw-p157', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
});

test('CW-P157: a cut menu never exposes the underlying app or tool names', async ({ page }) => {
  await useScenario(page, 'moduller-acik');
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const reply = await original(...args);
      const url = args[0] instanceof Request ? args[0].url : String(args[0]);
      const boot = url.includes('get_bootstrap');
      if (!reply.ok || (!boot && !url.includes('app_modules.get_manifest'))) return reply;
      const body = (await reply.json()) as { message: { apps: unknown[] } };
      if (boot) {
        Object.assign(body.message, {
          sidebars: [],
          workspaces: [],
          installed_apps: [],
          truncated: true,
        });
      } else {
        body.message.apps.unshift({
          name: 'sample_framework',
          screens: [
            { id: 'home', title: 'Sample_Framework' },
            { id: 'details', title: 'sample_framework.home' },
            { id: 'list', title: 'notes_list' },
          ],
          help_topics: [],
          tools: [{ name: ' sample_sync ' }],
        });
      }
      return new Response(JSON.stringify(body), { status: reply.status, headers: reply.headers });
    };
  });
  await page.goto('/administration/coverage');
  const gaps = page.getByRole('list', { name: 'Karşılığı olmayan yollar' });
  const external = page.getByRole('list', { name: 'Dış paketler' });
  await expect(page.getByText(/Sunucu menüyü çok büyük olduğu için göndermedi/)).toBeVisible();
  for (const list of [gaps, external]) {
    await expect(list).not.toContainText(/sample_framework|sample_sync|notes|tasks/i);
    await expect(list.getByText('Ekran 1')).toBeVisible();
    await expect(list.getByText('Ekran 2')).toBeVisible();
    await expect(list.getByText('Ekran 3')).toBeVisible();
    await expect(list.getByText('İşlem 1')).toBeVisible();
    await expect(list.getByText('Not özeti')).toBeVisible();
  }
  await test.info().attach('cw-p157-cut', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
});

/** Adds core menu rows to the boot data. While `holdBootstrap` is set, the reply waits. With `failBootstrap` it fails. */
async function addCoreMenu(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { holdBootstrap?: boolean; failBootstrap?: boolean };
    const original = window.fetch.bind(window);
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const reply = await original(...args);
      const url = args[0] instanceof Request ? args[0].url : String(args[0]);
      if (!url.includes('get_bootstrap') || !reply.ok) return reply;
      while (state.holdBootstrap) await new Promise((resolve) => setTimeout(resolve, 50));
      if (state.failBootstrap) throw new TypeError('network');
      const body = (await reply.json()) as { message: { sidebars: unknown[] } };
      const note = { type: 'Link', link_type: 'DocType', link_to: 'Note' };
      body.message.sidebars.push({
        name: 'notes_group',
        data: {
          app: 'notes',
          items: [{ type: 'Link', link_type: 'Page', link_to: 'notes_list' }],
        },
      });
      body.message.sidebars.push({
        name: 'Genel',
        data: {
          label: 'Genel',
          module: 'General',
          items: [
            { type: 'Section Break', label: 'Ayraç satırı', link_type: 'DocType' },
            { ...note, label: 'Not listesi' },
            { ...note, label: 'Not kısayolu' },
            {
              type: 'Link',
              label: 'Yardım sitesi',
              link_type: 'URL',
              url: 'https://yardim.example.test',
            },
          ],
        },
      });
      return new Response(JSON.stringify(body), { status: reply.status, headers: reply.headers });
    };
  });
}

test('CW-P157: a URL row is a gap and measuring again keeps the button and the result', async ({
  page,
}) => {
  await useScenario(page, 'moduller-acik');
  await addCoreMenu(page);
  await page.goto('/administration/coverage');
  const gaps = page.getByRole('list', { name: 'Karşılığı olmayan yollar' });
  await expect(gaps.getByText('Yardım sitesi')).toBeVisible({ timeout: 30_000 });
  for (const list of [gaps, page.getByRole('list', { name: 'Dış paketler' })]) {
    await expect(list).not.toContainText(/notes_list|notes_group/);
    await expect(list.getByText('Menü 1')).toBeVisible();
  }
  const core = page.getByRole('list', { name: 'Çekirdek' });
  await expect(core.getByRole('listitem')).toHaveCount(4);
  await expect(core.getByRole('listitem').first()).toContainText('Çekirdek · Menü · Genel');
  await expect(core).not.toContainText('Ayraç satırı');

  await page.evaluate(() => Object.assign(window, { holdBootstrap: true }));
  const refresh = page.getByRole('button', { name: 'Yeniden ölç' });
  await refresh.focus();
  await page.keyboard.press('Enter');
  const notice = page.getByRole('status').filter({ hasText: 'Yeniden ölçülüyor.' });
  await expect(notice).toBeInViewport();
  // The waiting button looks different from a ready one.
  await expect(refresh).toHaveCSS('cursor', 'not-allowed');
  await expect(refresh).toBeFocused();
  await expect(gaps.getByText('Yardım sitesi')).toBeVisible();
  const measured = await layout(page);
  expect(measured.overflow).toBeLessThanOrEqual(0);
  expect(measured.small).toEqual([]);
  const axe = await new AxeBuilder({ page }).include('.module-page').analyze();
  expect(axe.violations).toEqual([]);
  await test.info().attach('cw-p157-measuring', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  await page.evaluate(() => Object.assign(window, { holdBootstrap: false }));
  await expect(page.getByText('Ölçüm yenilendi.')).toBeVisible();
  await expect(refresh).toBeFocused();

  // A failed measurement keeps the old result and says that it is old.
  await page.evaluate(() => Object.assign(window, { failBootstrap: true }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Yeni ölçüm yapılamadı. Ekrandaki sonuç eski.')).toBeInViewport();
  await expect(gaps.getByText('Yardım sitesi')).toBeVisible();
  await expect(refresh).toBeFocused();
});

test('CW-P157: 200 % text keeps the page inside 320 px', async ({ page }) => {
  await useScenario(page, 'moduller-acik');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/administration/coverage');
  await expect(page.getByRole('list', { name: 'Dış paketler' })).toBeVisible({ timeout: 30_000 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.evaluate(() => {
    document.querySelectorAll<HTMLElement>('.module-page').forEach((el) => {
      el.style.fontSize = `${Number.parseFloat(getComputedStyle(el).fontSize) * 2}px`;
    });
  });
  // Only this page is measured. The shell's own parts are not part of this task.
  const outside = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return Array.from(document.querySelectorAll('.module-page *'))
      .filter((el) => el.getBoundingClientRect().right > width + 1)
      .map((el) => el.textContent?.trim().slice(0, 30));
  });
  expect(outside).toEqual([]);
  await expect(page.getByRole('button', { name: 'Yeniden ölç' })).toBeVisible();
});

test('CW-P157: a reseller account cannot open the coverage page', async ({ page }) => {
  await useScenario(page, 'rol-reseller-admin');
  await page.goto('/administration/coverage');
  await expect(page.getByText(/Bu sayfayı açma yetkiniz yok/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Çekirdek' })).toHaveCount(0);
});
