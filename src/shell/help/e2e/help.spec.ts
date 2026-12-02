import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from '../../../../tests/setup/playwright-fixtures';
import { isRingShadow, splitShadows } from '../../../../tests/setup/odak-gostergesi';

/**
 * G-137: yardım kulakçığı ve kendi kendine destek modu.
 * Kayıt sayfası sahte sunucudan gelir. Alan yardım işareti bu sayfada denenir.
 */
const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;
const RECORD = `${LIST}/ORNEK-0003`;
const FIELD = 'Örnek başlık';

/** Yan yana yerleşim için gereken genişlik: sidebar 288 + panel 280 + okunur içerik 600. */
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
  await expect(page.getByRole('textbox', { name: new RegExp(FIELD) })).toHaveValue('Örnek veri 3');
}

/**
 * Klavyeyle sonraki ya da önceki öğeye geçer.
 * WebKit Tab tuşuyla düğmelere gitmez. Safari'de bu iş için Option+Tab kullanılır.
 * Bu yüzden WebKit'te tuşa Alt eklenir. Olay yine Tab tuşudur.
 */
function tabKey(browserName: string, back = false) {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  return `${alt}${back ? 'Shift+' : ''}Tab`;
}

/** Açılış ve solma hareketleri bitene kadar bekler. */
async function motionDone(page: Page) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
  );
}

/**
 * Sayfayı aşağı kaydırır.
 * Dokunmatik profillerde fare tekerleği kullanılmaz; sayfa betikle kayar.
 * Başsız Linux Chromium'da CDP parmak hareketi (`Input.synthesizeScrollGesture`)
 * `window.scrollY` üretmediği için dokunmatik Chromium ve WebKit aynı yolu kullanır.
 * Masaüstünde fare tekerleği kullanılır.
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
  // Her test kapalı modla başlar. Tercih tarayıcıda saklanır.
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

  // Beklenen: kulakçık sağ kenara değer. Sayfa kayınca ekrandaki yeri değişmez.
  // Profil dokunmatikse fare tekerleği kullanılmaz; sayfa betikle kaydırılır.
  test('kulakçık sağ kenara yapışıktır ve kaydırmada yerinde kalır', async ({ page, hasTouch }) => {
    await openRecord(page);
    // Kaydırma denemesi anlamlı olsun diye sayfa ekrandan uzun yapılır.
    await page.locator('#main').evaluate((el) => {
      const pad = document.createElement('div');
      pad.style.blockSize = '200vh';
      el.append(pad);
    });
    // Kaydırma çubuğu varsa sağ kenar onun solundadır.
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
    // Odak panele taşınır.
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

  // Beklenen: klavyeyle kulakçığa gelinir. Odak göstergesi kutuyu çevreleyen halka değildir.
  // WebKit'te klavye geçişi Alt ile yapılır. Bkz. `tabKey`.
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
  // Beklenen: panel kodu sayfayla birlikte inmez. Kulakçık ilk kez açılınca iner.
  // Parça adı `HelpPanel-` ile başlar.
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
// Beklenen: panel parçası inmezse kabuk ve yazılan girdi yerinde kalır. Kullanıcı hata iletisini görür.
// Kulakçığa yeniden basınca parça yeniden istenir ve panel açılır.
test.describe('panel parçası inmezse', () => {
  test('kabuk yerinde kalır; yeniden deneme paneli açar', async ({ page, context }) => {
    await openRecord(page);
    const field = page.getByRole('textbox', { name: new RegExp(FIELD) });
    await field.fill('Taslak');
    // Sahte sunucunun servis işçisi isteği karşılar. Bu yüzden `page.route` parçayı kesemez.
    // Bağlantı kesilir. Böylece parça isteği telefonun çevrimdışı kalması gibi başarısız olur.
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

// PR #40 incelemesi, küçük not 8 (AJA-2668).
// Beklenen: kulakçığın ve sayfa yardım işaretinin dokunma alanı `--hit-target` kadardır.
// Bu değer ince işaretçide 44 px, dokunmatik ekranda 48 px olur.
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
    // Kulakçık sağ kenardadır. Dokunma katmanı içeri doğru genişler.
    const inner = { x: box.x + box.width - hit + 1, y: box.y + box.height / 2 };
    const onTab = await page.evaluate(
      ({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.shell-help-tab'),
      inner,
    );
    expect(onTab).toBe(true);
    await page.mouse.click(inner.x, inner.y);
    await expect(tab(page)).toHaveAttribute('aria-expanded', 'true');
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
    await expect(page.getByRole('textbox', { name: new RegExp(FIELD) })).toBeVisible();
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
// Bileşen "record-form" üç bağlantı verir. "Örnek başlık" alanı destek bağlantısı vermez.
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

// QA bulgusu (AJA-2702, AJA-2715): yardım isteği başarısız olur.
// Beklenen: panel hata olduğunu söyler. "Yardım metni yok" yazmaz.
// Sabit panelde kullanıcı aynı işarete yeniden basar ve istek yeniden gider.
// Çekmece sayfayı kapatır. Bu yüzden kullanıcı önce çekmeceyi kapatır, sonra işarete basar.
// Sahte sunucu bu senaryoda ilk yardım isteğine hata verir, sonraki isteği karşılar.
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

test.describe('sağ yuva ve çekmece', () => {
  test('geniş ekranda panel içerikle yan yana durur', async ({ page }) => {
    test.skip(!docked(page), 'yalnız yan yana sığan genişlik');
    await openRecord(page);
    await tab(page).click();
    // Panel ilk açılışta yüklenir. Ölçüm panel görününce yapılır.
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).not.toHaveAttribute('role', 'dialog');
    const main = await page.locator('#main').boundingBox();
    const box = await panel(page).boundingBox();
    expect(Math.round((main?.x ?? 0) + (main?.width ?? 0))).toBeLessThanOrEqual(
      Math.round(box?.x ?? 0) + 1,
    );
    // Sayfa etkileşime açık kalır.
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

// Beklenen: açık panelde axe ihlali yoktur. Ölçüm solma bittikten sonra yapılır.
// Solma sürerken renkler yarı saydamdır. O anki karşıtlık gerçek görünümü göstermez.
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

// ProPR bulguları 3, 4, 5 ve 6 (AJA-2947).
test.describe('AJA-2947: ProPR bulguları', () => {
  async function modeOn(page: Page) {
    await openRecord(page);
    await tab(page).click();
    await modeSwitch(page).click();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
  }

  // Bulgu 3. Beklenen: sabit panel solarken yerinde kalır. Kenar çubuğu ve içerik sıçramaz.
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
    // Solma süren karelerde panel hâlâ çizilir. Bu karelerde yerleşim açık hâldeki gibidir.
    for (const frame of frames.slice(1).filter((f) => f.shown)) {
      expect(frame.panel).toEqual(open.panel);
      expect(frame.mainLeft).toBe(open.mainLeft);
      expect(frame.mainHeight).toBe(open.mainHeight);
    }
    await expect(panel(page)).toBeHidden();
  });

  // Bulgu 4. Beklenen: kullanıcı kulakçığa basarak kapatır. Odak kulakçıkta kalır, sayfa kaymaz.
  test('paneli alan işareti açar; kulakçık kapatınca odak kulakçıkta kalır', async ({ page }) => {
    test.skip(!docked(page), 'çekmece modunda kulakçık panelin altındadır');
    await modeOn(page);
    await marker(page).click();
    await expect(panel(page).getByRole('heading', { name: FIELD })).toBeVisible();
    await tab(page).click();
    await expect(panel(page)).toBeHidden();
    await expect(tab(page)).toBeFocused();
  });

  // Bulgu 5. Beklenen: geniş ekranda kulakçık yapay zekâ panelinin üstüne binmez.
  // Panel yan sütunsa kulakçık panelin solundadır. Panel iletişim kutusuysa kulakçık gizlidir.
  test('kulakçık açık yapay zekâ panelinin üstüne binmez', async ({ page }) => {
    await openRecord(page);
    const wide = (await page.locator('.shell').getAttribute('data-layout')) === 'wide';
    test.skip(!wide, 'telefonda yapay zekâ paneli modaldır ve kulakçığı örter');
    await page.getByRole('button', { name: 'Asistan', exact: true }).click();
    const assist = page.locator('.shell-assist');
    await expect(assist).toBeVisible();
    await motionDone(page);
    // Tablette panel sayfanın üstüne iletişim kutusu olarak açılır (AJA-4341).
    // Sayfanın geri kalanı etkileşim almaz. Kulakçık da gizlenir ve panelin üstüne binmez.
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
    // Kulakçık yine çalışır: yardımı açar ve yapay zekâ panelini kapatır.
    await tab(page).click();
    await expect(tab(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(assist).toBeHidden();
  });

  // Bulgu 6. Beklenen: alan yardım işaretinin dokunma alanı `--hit-target` kadardır.
  // Görünen işaret küçük kalır. Dokunma katmanı dört yöne taşar ve başka kontrolün altında kalmaz.
  test('alan yardım işaretinin dokunma alanı en az dokunma alanı tokenı kadardır', async ({
    page,
  }) => {
    await modeOn(page);
    const hits = await marker(page).evaluate((mark) => {
      // İşaret ekranın ortasına gelir. Böylece sabit üst ve alt çubuk ölçümü örtmez.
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

// AJA-6426 (G-138): alan yardımı formda görünür. Yardım yoksa "yardım iste" işlemi görünür.
// Sahte sunucu "Örnek başlık" alanına yardım metni verir. Öteki alanlara "yardım yok" yanıtı verir.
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

  /** Panel ve sayfa yatayda taşmaz. Paneldeki metin en az 14 CSS px'tir. */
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
