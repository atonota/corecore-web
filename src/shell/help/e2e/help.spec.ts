import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';
import { isRingShadow, splitShadows } from '../../../../tests/setup/odak-gostergesi';

/**
 * G-137: help tab and self-service support mode.
 * The record page comes from the mock server. The field help marker is tested on this page.
 */
const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;
const RECORD = `${LIST}/ORNEK-0003`;
const FIELD = 'Örnek başlık';
/** The first record load can pass 5 s on a loaded WebKit CI shard. */
const FIRST_LOAD = { timeout: 20_000 };

/** Width needed for the side-by-side layout: sidebar 288 + panel 280 + readable content 600. */
const DOCK_MIN = 288 + 280 + 600;

const tab = (page: Page) => page.getByRole('button', { name: 'Yardım', exact: true });
const panel = (page: Page) => page.locator('#shell-help');
const modeSwitch = (page: Page) => page.getByRole('switch', { name: 'Kendi kendine destek modu' });
const marker = (page: Page) => page.getByRole('button', { name: `${FIELD} alanının yardımı` });

const docked = (page: Page) => {
  const v = page.viewportSize();
  return !!v && v.width >= DOCK_MIN && v.height > 499;
};

async function openRecord(page: Page) {
  await page.goto(RECORD);
  await expect(page.getByRole('textbox', { name: new RegExp(FIELD) })).toHaveValue(
    'Örnek veri 3',
    FIRST_LOAD,
  );
}

/**
 * Moves to the next or previous element with the keyboard.
 * WebKit does not reach buttons with Tab. Safari uses Option+Tab for this.
 * So on WebKit Alt is added to the key. The event is still a Tab key.
 */
function tabKey(browserName: string, back = false) {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  return `${alt}${back ? 'Shift+' : ''}Tab`;
}

/** Waits until the open and fade motions finish. */
async function motionDone(page: Page) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
}

/**
 * Scrolls the page down.
 * Touch profiles do not use the mouse wheel; the page scrolls by script.
 * Headless Linux Chromium's CDP finger gesture (`Input.synthesizeScrollGesture`)
 * produces no `window.scrollY`, so touch Chromium and WebKit use the same path.
 * Desktop uses the mouse wheel.
 */
async function scrollDown(page: Page, hasTouch: boolean, by: number) {
  if (hasTouch) {
    await page.evaluate((y) => window.scrollBy(0, y), by);
  } else {
    await page.mouse.wheel(0, by);
  }
}

async function overflowX(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.beforeEach(async ({ page }) => {
  // Each test starts with the mode off. The preference is kept in the browser.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('g137-hazir')) {
      localStorage.removeItem('atonota.shell.selfHelp');
      sessionStorage.setItem('g137-hazir', '1');
    }
  });
});

test.describe('yardım kulakçığı', () => {
  test('kulakçık düğmedir; panel açılınca aria-expanded true olur', async ({ page }) => {
    await openRecord(page);
    const t = tab(page);
    await expect(t).toBeVisible();
    await expect(t).toHaveAttribute('aria-expanded', 'false');
    await expect(t).toHaveAttribute('aria-controls', 'shell-help');
    await t.click();
    await expect(t).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByRole('heading', { name: 'Sayfa yardımı' })).toBeVisible();
    await expect(panel(page).getByRole('heading', { name: 'Sık görevler' })).toBeVisible();
    await expect(modeSwitch(page)).toHaveAttribute('aria-checked', 'false');
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  // Expected: the tab touches the right edge. Its place on screen does not move when the page scrolls.
  // On a touch profile the mouse wheel is not used; the page is scrolled by script.
  test('kulakçık sağ kenara yapışıktır ve kaydırmada yerinde kalır', async ({ page, hasTouch }) => {
    await openRecord(page);
    // The page is made taller than the screen so the scroll check is meaningful.
    await page.locator('#main').evaluate((el) => {
      const pad = document.createElement('div');
      pad.style.blockSize = '200vh';
      el.append(pad);
    });
    // If there is a scrollbar, the right edge is to its left.
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    const before = await tab(page).boundingBox();
    expect(before).not.toBeNull();
    expect(Math.round((before?.x ?? 0) + (before?.width ?? 0))).toBeGreaterThanOrEqual(vw - 1);
    await scrollDown(page, hasTouch, 400);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const after = await tab(page).boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(1);
  });

  test('Escape paneli kapatır; odak kulakçığa döner', async ({ page }) => {
    await openRecord(page);
    await tab(page).click();
    await expect(panel(page)).toBeVisible();
    // Focus moves to the panel.
    await expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('#shell-help')))
      .toBe(true);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(tab(page)).toBeFocused();
    await expect(tab(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('klavyeyle açılır; Space anahtarı değiştirir', async ({ page }) => {
    await openRecord(page);
    await tab(page).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeVisible();
    await modeSwitch(page).focus();
    await page.keyboard.press('Space');
    await expect(modeSwitch(page)).toHaveAttribute('aria-checked', 'true');
  });

  // Expected: the keyboard reaches the tab. The focus indicator is not a ring around the box.
  // On WebKit keyboard navigation uses Alt. See `tabKey`.
  test('odak göstergesi çevreleyen halka değildir', async ({ page, browserName }) => {
    await openRecord(page);
    await tab(page).focus();
    await page.keyboard.press(tabKey(browserName, true));
    await expect(tab(page)).not.toBeFocused();
    await page.keyboard.press(tabKey(browserName));
    await expect(tab(page)).toBeFocused();
    const style = await tab(page).evaluate((el) => {
      const s = getComputedStyle(el);
      return { outline: s.outlineStyle, shadow: s.boxShadow };
    });
    expect(style.outline).toBe('none');
    expect(splitShadows(style.shadow).some(isRingShadow)).toBe(false);
  });

  // AJA-6226, F1: the focus line uses the shared `focus-indicator-color` token.
  // All shell buttons share the rule. A shell button outside help is checked too.
  test('odak çizgisi ortak odak rengindedir; yardım dışı kabuk düğmesi de aynıdır', async ({
    page,
  }) => {
    await openRecord(page);
    const colors = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--focus-indicator-color)';
      document.body.append(probe);
      const token = getComputedStyle(probe).color;
      probe.remove();
      const line = (el: Element | null) =>
        el ? getComputedStyle(el, '::after').backgroundColor : null;
      return {
        token,
        tab: line(document.querySelector('.shell-help-tab')),
        other: line(document.querySelector('.shell-iconbtn:not([data-help-close])')),
      };
    });
    expect(colors.token).not.toBe('');
    expect(colors.tab).toBe(colors.token);
    expect(colors.other).toBe(colors.token);
  });

  test('dokunmayla açılır ve kapanır', async ({ page }, info) => {
    test.skip(!info.project.use.hasTouch, 'yalnız dokunma profili');
    await openRecord(page);
    await tab(page).tap();
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Yardımı kapat' }).tap();
    await expect(panel(page)).toBeHidden();
  });
});

test.describe('ilk yük', () => {
  // Expected: the panel code does not download with the page. It downloads when the tab first opens.
  // The chunk name starts with `HelpPanel-`.
  test('panel kodu kulakçık açılınca iner', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(r.url());
    });
    await openRecord(page);
    await page.waitForLoadState('networkidle');
    const isPanel = (u: string) => /\/HelpPanel-[\w-]+\.js$/.test(new URL(u).pathname);
    expect(scripts.filter(isPanel)).toEqual([]);
    await tab(page).click();
    await expect(modeSwitch(page)).toBeVisible();
    expect(scripts.filter(isPanel)).toHaveLength(1);
  });
});

// PR #40 incelemesi, bulgu 2 (AJA-2668).
// Expected: if the panel chunk fails, the shell and the typed input stay in place. The user sees the error message.
// Pressing the tab again requests the chunk again and the panel opens.
test.describe('panel parçası inmezse', () => {
  test('kabuk yerinde kalır; yeniden deneme paneli açar', async ({ page, context }) => {
    await openRecord(page);
    const field = page.getByRole('textbox', { name: new RegExp(FIELD) });
    await field.fill('Taslak');
    // The mock server's service worker answers requests. So `page.route` cannot block the chunk.
    // The connection is cut. So the chunk request fails like a phone going offline.
    await context.setOffline(true);
    await tab(page).click();
    const alert = page.getByRole('alert').filter({ hasText: 'Yardım yüklenemedi' });
    await expect(alert).toBeVisible();
    await expect(field).toHaveValue('Taslak');
    await expect(tab(page)).toHaveAttribute('aria-expanded', 'false');
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await context.setOffline(false);
    await tab(page).click();
    await expect(modeSwitch(page)).toBeVisible();
    await expect(alert).toHaveCount(0);
  });
});

// PR #40 review, minor note 8 (AJA-2668).
// Expected: the touch area of the tab and of the page help marker equals `--hit-target`.
// This value is 44 px for a fine pointer and 48 px on a touch screen.
test.describe('dokunma alanı', () => {
  const hitTarget = (page: Page) =>
    page.evaluate(() =>
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hit-target')),
    );

  test('kulakçığın dokunma alanı en az dokunma alanı tokenı kadardır', async ({ page }) => {
    await openRecord(page);
    const hit = await hitTarget(page);
    expect(hit).toBeGreaterThanOrEqual(44);
    const box = await tab(page).boundingBox();
    if (!box) throw new Error('kulakçık görünmüyor');
    expect(box.height).toBeGreaterThanOrEqual(hit);
    // The tab is at the right edge. The touch layer grows inwards.
    const inner = { x: box.x + box.width - hit + 1, y: box.y + box.height / 2 };
    const onTab = await page.evaluate(
      ({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.shell-help-tab'),
      inner,
    );
    expect(onTab).toBe(true);
    await page.mouse.click(inner.x, inner.y);
    await expect(tab(page)).toHaveAttribute('aria-expanded', 'true');
  });

  // AJA-6226, F2: the touch layer of the tab does not cover the content.
  test('içerik sağda dokunma alanı kadar yer bırakır', async ({ page }) => {
    await openRecord(page);
    const hit = await hitTarget(page);
    const pad = await page
      .locator('.shell-main')
      .evaluate((el) => parseFloat(getComputedStyle(el).paddingInlineEnd));
    expect(pad).toBeGreaterThanOrEqual(hit);
  });

  test('sayfa yardım işareti en az dokunma alanı tokenı kadardır', async ({ page }) => {
    await openRecord(page);
    const hit = await hitTarget(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    const box = await page.getByRole('button', { name: 'Bu sayfanın yardımı' }).boundingBox();
    if (!box) throw new Error('sayfa yardım işareti görünmüyor');
    expect(box.height).toBeGreaterThanOrEqual(hit);
    expect(box.width).toBeGreaterThanOrEqual(hit);
  });
});

test.describe('kendi kendine destek modu', () => {
  test('mod kapalıyken alan işareti yoktur; açılınca alan adıyla görünür', async ({ page }) => {
    await openRecord(page);
    await expect(marker(page)).toHaveCount(0);
    await tab(page).click();
    await modeSwitch(page).click();
    await expect(modeSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(marker(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /sayfanın yardımı$/ })).toBeVisible();
  });

  test('tercih saklanır; sayfa yenilenince mod açık kalır', async ({ page }) => {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.reload();
    await expect(page.getByRole('textbox', { name: new RegExp(FIELD) })).toBeVisible(FIRST_LOAD);
    await expect(marker(page)).toBeVisible();
  });

  test('alan işareti paneli alan yardımıyla açar; Escape odağı işarete döndürür', async ({
    page,
  }) => {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    await marker(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByRole('heading', { name: FIELD })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(marker(page)).toBeFocused();
  });
});

// G-138 sunucu verisi sahte sunucudan gelir (src/mocks/handlers.ts).
// Component "record-form" gives three links. The "Sample title" field gives no support link.
test.describe('bileşen yardımı ve bağlantılar', () => {
  const component = (page: Page) =>
    page.getByRole('button', { name: 'Kayıt formu bileşeninin yardımı' });

  async function modeOn(page: Page) {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
  }

  test('mod kapalıyken bileşen işareti yoktur; açılınca bileşen adıyla görünür', async ({
    page,
  }) => {
    await openRecord(page);
    await expect(component(page)).toHaveCount(0);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    await expect(component(page)).toBeVisible();
  });

  test('bileşen işareti tur, belge ve destek bağlantısını sunucudan gösterir', async ({ page }) => {
    await modeOn(page);
    await component(page).click();
    const p = panel(page);
    await expect(p).toBeVisible();
    await expect(p.getByRole('heading', { name: 'Kayıt formu' })).toBeVisible();
    await expect(p.getByRole('link', { name: 'Tur' })).toHaveAttribute(
      'href',
      '/tours/record-form',
    );
    await expect(p.getByRole('link', { name: 'Belge' })).toHaveAttribute(
      'href',
      'https://docs.example.test/kayit-formu',
    );
    await expect(p.getByRole('link', { name: 'Destek talebi' })).toHaveAttribute(
      'href',
      '/helpdesk/new',
    );
    for (const name of ['Tur', 'Belge', 'Destek talebi']) {
      const size = await p
        .getByRole('link', { name })
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBeGreaterThanOrEqual(14);
    }
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
    await expect(p).toBeHidden();
    await expect(component(page)).toBeFocused();
  });

  test('sunucu vermeyen bağlantı çizilmez', async ({ page }) => {
    await modeOn(page);
    await marker(page).click();
    const p = panel(page);
    await expect(p.getByRole('link', { name: 'Belge' })).toBeVisible();
    await expect(p.getByRole('link', { name: 'Tur' })).toBeVisible();
    await expect(p.getByRole('link', { name: 'Destek talebi' })).toHaveCount(0);
  });
});

// QA finding (AJA-2702, AJA-2715): the help request fails.
// Expected: the panel says there is an error. It does not say "No help text".
// In the docked panel the user presses the same marker again and the request goes again.
// The drawer covers the page. So the user first closes the drawer, then presses the marker.
// In this scenario the mock server fails the first help request and answers the next one.
test.describe('yardım isteği başarısız olursa', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() =>
      sessionStorage.setItem('atonota.mock-senaryo', 'yardim-ilk-istek-hatasi'),
    );
  });

  test('panel hatayı söyler; işarete yeniden basınca yardım gelir', async ({ page }) => {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    const component = page.getByRole('button', { name: 'Kayıt formu bileşeninin yardımı' });
    await component.click();
    const p = panel(page);
    const alert = p.getByRole('alert').filter({ hasText: 'Yardım yüklenemedi' });
    await expect(alert).toBeVisible();
    await expect(p.getByText('Bu bileşen için yardım metni yok.')).toHaveCount(0);
    const size = await alert.evaluate((el) =>
      Math.min(
        ...[el, ...el.querySelectorAll('*')].map((n) => parseFloat(getComputedStyle(n).fontSize)),
      ),
    );
    expect(size).toBeGreaterThanOrEqual(14);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    expect(await p.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

    if (docked(page)) {
      await expect(p).toHaveAttribute('data-mode', 'dock');
    } else {
      await page.keyboard.press('Escape');
      await expect(p).toBeHidden();
    }
    await component.click();
    await expect(p.getByRole('link', { name: 'Belge' })).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(tab(page)).toHaveAttribute('aria-expanded', 'true');
  });
});

// AJA-6226, F3: the error message has a "Try again" button under it.
// On a phone the marker is behind the drawer. The user tries again without closing the drawer.
test.describe('yardım isteği başarısız olursa: yeniden dene', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() =>
      sessionStorage.setItem('atonota.mock-senaryo', 'yardim-ilk-istek-hatasi'),
    );
  });

  test('"Yeniden dene" düğmesi paneli kapatmadan yardımı getirir', async ({ page }) => {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Kayıt formu bileşeninin yardımı' }).click();
    const p = panel(page);
    const alert = p.getByRole('alert').filter({ hasText: 'Yardım yüklenemedi' });
    await expect(alert).toBeVisible();
    await p.getByRole('button', { name: 'Yeniden dene' }).click();
    await expect(p.getByRole('link', { name: 'Belge' })).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(p).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('sağ yuva ve çekmece', () => {
  test('geniş ekranda panel içerikle yan yana durur', async ({ page }) => {
    test.skip(!docked(page), 'yalnız yan yana sığan genişlik');
    await openRecord(page);
    await tab(page).click();
    // The panel loads on first open. The measurement is taken once the panel is visible.
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).not.toHaveAttribute('role', 'dialog');
    const main = await page.locator('#main').boundingBox();
    const box = await panel(page).boundingBox();
    expect(Math.round((main?.x ?? 0) + (main?.width ?? 0))).toBeLessThanOrEqual(
      Math.round(box?.x ?? 0) + 1,
    );
    // The page stays interactive.
    await page.getByRole('textbox', { name: new RegExp(FIELD) }).fill('Yan yana');
    await expect(page.getByRole('textbox', { name: new RegExp(FIELD) })).toHaveValue('Yan yana');
  });

  test('yer yetmezse panel tam ekran çekmece olur', async ({ page }) => {
    test.skip(docked(page), 'yalnız dar yerleşim');
    await openRecord(page);
    await tab(page).click();
    await expect(panel(page)).toHaveAttribute('role', 'dialog');
    await expect(panel(page)).toHaveAttribute('aria-modal', 'true');
    const vp = page.viewportSize();
    await expect
      .poll(async () => {
        const b = await panel(page).boundingBox();
        return b ? [Math.round(b.x), Math.round(b.width), Math.round(b.height)] : null;
      })
      .toEqual([0, vp?.width ?? 0, vp?.height ?? 0]);
    await expect(page.locator('#main')).toHaveAttribute('inert', '');
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test('yön değişince açık panel, anahtar ve girdi korunur', async ({ page }) => {
    const vp = page.viewportSize();
    test.skip(!vp || vp.width > 430, 'yalnız dikey telefon');
    if (!vp) return;
    await openRecord(page);
    await page.getByRole('textbox', { name: new RegExp(FIELD) }).fill('Yön değişti');
    await tab(page).click();
    await modeSwitch(page).click();
    await modeSwitch(page).focus();
    await page.setViewportSize({ width: vp.height, height: vp.width });
    await expect(panel(page)).toBeVisible();
    await expect(modeSwitch(page)).toHaveAttribute('aria-checked', 'true');
    await expect(modeSwitch(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('textbox', { name: new RegExp(FIELD) })).toHaveValue('Yön değişti');
  });
});

// Expected: no axe violations in the open panel. The check runs after the fade ends.
// During the fade colours are semi-transparent. Contrast at that moment is not the real look.
test('açık panel axe denetiminden geçer', async ({ page }) => {
  await openRecord(page);
  await tab(page).click();
  await modeSwitch(page).click();
  await expect(panel(page)).toBeVisible();
  await motionDone(page);
  await expect(panel(page)).toHaveCSS('opacity', '1');
  const result = await new AxeBuilder({ page })
    .include('#shell-help')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
});

test('bağlantılı bileşen paneli axe denetiminden geçer', async ({ page }) => {
  await openRecord(page);
  await tab(page).click();
  await modeSwitch(page).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Kayıt formu bileşeninin yardımı' }).click();
  await expect(panel(page).getByRole('link', { name: 'Destek talebi' })).toBeVisible();
  await motionDone(page);
  await expect(panel(page)).toHaveCSS('opacity', '1');
  const result = await new AxeBuilder({ page })
    .include('#shell-help')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
});

// ProPR findings 3, 4, 5 and 6 (AJA-2947).
test.describe('AJA-2947: ProPR bulguları', () => {
  async function modeOn(page: Page) {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
  }

  // Finding 3. Expected: the docked panel stays in place while fading. The sidebar and content do not jump.
  test('sabit panel kapanırken panel ve içerik yerinden oynamaz', async ({ page }) => {
    test.skip(!docked(page), 'yalnız yan yana sığan genişlik');
    await openRecord(page);
    await tab(page).click();
    await expect(panel(page)).toBeVisible();
    await motionDone(page);
    const frames = await page.evaluate(async () => {
      const snap = () => {
        const p = document.getElementById('shell-help') as HTMLElement;
        const m = document.getElementById('main') as HTMLElement;
        const pr = p.getBoundingClientRect();
        const mr = m.getBoundingClientRect();
        return {
          shown: getComputedStyle(p).display !== 'none',
          panel: [pr.left, pr.top, pr.width, pr.height].map(Math.round),
          mainLeft: Math.round(mr.left),
          mainHeight: Math.round(mr.height),
        };
      };
      const out = [snap()];
      document.querySelector<HTMLElement>('.shell-help-tab')?.click();
      for (let i = 0; i < 3; i += 1) {
        await new Promise((done) => requestAnimationFrame(done));
        out.push(snap());
      }
      return out;
    });
    const open = frames[0];
    if (!open) throw new Error('ölçüm yok');
    // In frames during the fade the panel is still drawn. In these frames the layout matches the open state.
    for (const frame of frames.slice(1).filter((f) => f.shown)) {
      expect(frame.panel).toEqual(open.panel);
      expect(frame.mainLeft).toBe(open.mainLeft);
      expect(frame.mainHeight).toBe(open.mainHeight);
    }
    await expect(panel(page)).toBeHidden();
  });

  // Finding 4. Expected: the user closes by pressing the tab. Focus stays on the tab, the page does not scroll.
  test('paneli alan işareti açar; kulakçık kapatınca odak kulakçıkta kalır', async ({ page }) => {
    test.skip(!docked(page), 'çekmece modunda kulakçık panelin altındadır');
    await modeOn(page);
    await marker(page).click();
    await expect(panel(page).getByRole('heading', { name: FIELD })).toBeVisible();
    await tab(page).click();
    await expect(panel(page)).toBeHidden();
    await expect(tab(page)).toBeFocused();
  });

  // Finding 5. Expected: on a wide screen the tab does not overlap the AI panel.
  // If the panel is a side column, the tab is to its left. If the panel is a dialog, the tab is hidden.
  test('kulakçık açık yapay zekâ panelinin üstüne binmez', async ({ page }) => {
    await openRecord(page);
    const wide = (await page.locator('.shell').getAttribute('data-layout')) === 'wide';
    test.skip(!wide, 'telefonda yapay zekâ paneli modaldır ve kulakçığı örter');
    await page.getByRole('button', { name: 'Asistan', exact: true }).click();
    const assist = page.locator('.shell-assist');
    await expect(assist).toBeVisible();
    await motionDone(page);
    // On a tablet the panel opens as a dialog over the page (AJA-4341).
    // The rest of the page is inert. The tab is hidden too and does not overlap the panel.
    if ((await assist.getAttribute('data-mode')) === 'overlay') {
      await expect(tab(page)).toBeHidden();
      await page.getByRole('button', { name: 'Asistanı kapat' }).click();
      await expect(assist).toBeHidden();
      await expect(tab(page)).toBeVisible();
      return;
    }
    const a = await assist.boundingBox();
    const b = await tab(page).boundingBox();
    if (!a || !b) throw new Error('panel ya da kulakçık görünmüyor');
    expect(Math.round(b.x + b.width)).toBeLessThanOrEqual(Math.round(a.x) + 1);
    // The tab still works: it opens help and closes the AI panel.
    await tab(page).click();
    await expect(tab(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(assist).toBeHidden();
  });

  // Finding 6. Expected: the touch area of the field help marker equals `--hit-target`.
  // The visible marker stays small. The touch layer spills in four directions and is not under another control.
  test('alan yardım işaretinin dokunma alanı en az dokunma alanı tokenı kadardır', async ({
    page,
  }) => {
    await modeOn(page);
    const hits = await marker(page).evaluate((mark) => {
      // The marker is moved to the middle of the screen. So the fixed top and bottom bars do not cover the measurement.
      mark.scrollIntoView({ block: 'center' });
      const hit = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--hit-target'),
      );
      const r = mark.getBoundingClientRect();
      const reach = hit / 2 - 1;
      const on = (dx: number, dy: number) => {
        const at = document.elementFromPoint(r.left + r.width / 2 + dx, r.top + r.height / 2 + dy);
        return !!at && mark.contains(at);
      };
      return {
        hit,
        left: on(-reach, 0),
        right: on(reach, 0),
        top: on(0, -reach),
        bottom: on(0, reach),
      };
    });
    expect(hits.hit).toBeGreaterThanOrEqual(44);
    expect(hits).toEqual({ hit: hits.hit, left: true, right: true, top: true, bottom: true });
  });
});

// AJA-6426 (G-138): field help shows in the form. Without help the "request help" action shows.
// The fake server returns help text for the `title` field. It answers "no help" for the other fields.
test.describe('alan yardımı ve "yardım iste" işlemi', () => {
  const NOTE = 'Açıklama';
  const noteMarker = (page: Page) => page.getByRole('button', { name: `${NOTE} alanının yardımı` });
  const requestHelp = (page: Page) => panel(page).getByRole('button', { name: 'Yardım iste' });

  async function modeOn(page: Page) {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
  }

  /** The panel and the page do not overflow horizontally. Text in the panel is at least 14 CSS px. */
  async function fits(page: Page) {
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    expect(await panel(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
      0,
    );
    const size = await panel(page).evaluate((el) =>
      Math.min(
        ...[...el.querySelectorAll('p, h3, button, a')]
          .filter((n) => n.getClientRects().length > 0)
          .map((n) => parseFloat(getComputedStyle(n).fontSize)),
      ),
    );
    expect(size).toBeGreaterThanOrEqual(14);
  }

  test('yardım metni olan alanda metin görünür; "yardım iste" görünmez', async ({ page }) => {
    await modeOn(page);
    await marker(page).click();
    await expect(
      panel(page).getByText('Kaydın kısa adını yazın. Ad listede görünür.'),
    ).toBeVisible();
    await expect(requestHelp(page)).toHaveCount(0);
    await fits(page);
  });

  test('yardımı olmayan alanda "yardım iste" görünür; dokununca asistan açılır', async ({
    page,
    hasTouch,
  }) => {
    await modeOn(page);
    if (hasTouch) await noteMarker(page).tap();
    else await noteMarker(page).click();
    await expect(panel(page).getByText('Bu alan için yardım metni yok.')).toBeVisible();
    await expect(requestHelp(page)).toBeVisible();
    await fits(page);
    if (hasTouch) await requestHelp(page).tap();
    else await requestHelp(page).click();
    await expect(page.locator('#shell-assist')).toHaveAttribute('data-open', 'true');
    await expect(panel(page)).toBeHidden();
  });

  test('klavyeyle açılır; "yardım iste" Enter ile asistanı açar', async ({ page }) => {
    await modeOn(page);
    await noteMarker(page).focus();
    await page.keyboard.press('Enter');
    await expect(requestHelp(page)).toBeVisible();
    await requestHelp(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#shell-assist')).toHaveAttribute('data-open', 'true');
    await expect(page.locator('#shell-assist')).toContainText(/./);
    await page.keyboard.press('Escape');
    await expect(noteMarker(page)).toBeFocused();
  });

  test.describe('uzun yardım metni', () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() =>
        sessionStorage.setItem('atonota.mock-senaryo', 'yardim-uzun-metin'),
      );
    });

    test('uzun metin ve uzun sözcük panelden taşmaz', async ({ page }) => {
      await modeOn(page);
      await marker(page).click();
      await expect(panel(page).getByText(/Kayıtbaşlığıgereklidir/)).toBeVisible();
      await fits(page);
    });
  });
});
