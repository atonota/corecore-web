import type { Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

/**
 * VIEW-13 (CW-P150): on a wide screen the record opens beside its list. On a phone it is a full page.
 * The data comes from the mock server's sample records only.
 */
const LIST = `/ornek/${encodeURIComponent('örnek-kayıt')}`;
const QUERY = '?size=20';
const RECORD = `${LIST}/ORNEK-0003${QUERY}`;

async function overflowX(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

const split = (page: Page) => page.locator('[data-record-layout]');
const list = (page: Page) => page.locator('[data-record-part="list"]');
const record = (page: Page) => page.locator('[data-record-part="record"]');
/** The first load fetches the shell, the list and the record chunks; under parallel workers it can take longer. */
const FIRST_LOAD = { timeout: 20_000 };

const address = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;
const title = (page: Page) => record(page).getByRole('textbox', { name: /Örnek başlık/ });
/** Presses the empty right edge of a row in the side list, beside its texts. */
const pressRow = async (page: Page, name: string) => {
  const row = list(page).locator('li', { hasText: name });
  await row.click({ position: { x: ((await row.boundingBox())?.width ?? 20) - 10, y: 10 } });
};
const skipNarrow = (page: Page) =>
  test.skip((page.viewportSize()?.width ?? 0) < 1440, 'Yan panel yalnız geniş ekranda vardır.');

/** The answer to a save comes two seconds late. `fail`: the server refuses it. */
async function slowSave(page: Page, fail: boolean): Promise<void> {
  await page.addInitScript((refuse) => {
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method !== 'PUT') return send(request);
      await new Promise((done) => setTimeout(done, 2000));
      return refuse ? new Response('{}', { status: 500 }) : send(request);
    };
  }, fail);
}

async function openRecord(page: Page): Promise<void> {
  await page.goto(RECORD);
  await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
    'Örnek veri 3',
    FIRST_LOAD,
  );
}

test.describe('VIEW-13 kayıt yan paneli', () => {
  test('paylaşılan kayıt adresi dar ekranda tam sayfa, geniş ekranda yan panel açar', async ({
    page,
  }) => {
    await openRecord(page);
    const width = page.viewportSize()?.width ?? 0;
    if (width < 1440) {
      await expect(split(page)).toHaveAttribute('data-record-layout', 'page');
      await expect(list(page)).toHaveCount(0);
    } else {
      await expect(split(page)).toHaveAttribute('data-record-layout', 'side');
      const open = list(page).getByRole('link', { name: 'ORNEK-0003' }).first();
      await expect(open).toHaveAttribute('aria-current', 'page');
      const listBox = await list(page).boundingBox();
      const recordBox = await record(page).boundingBox();
      expect(listBox && recordBox && listBox.x + listBox.width <= recordBox.x + 1).toBe(true);
    }
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test('yan listeden başka kayıt klavyeyle açılır, Geri ve Kapat sorguyu korur', async ({
    page,
  }) => {
    skipNarrow(page);
    await openRecord(page);
    const other = list(page).getByRole('link', { name: 'ORNEK-0002' }).first();
    await other.focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe(`${LIST}/ORNEK-0002${QUERY}`);
    await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
      'Örnek veri 2',
    );
    await page.goBack();
    await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toHaveValue(
      'Örnek veri 3',
    );
    const close = record(page).getByRole('link', { name: 'Kapat' });
    await close.focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
      .toBe(`${LIST}${QUERY}`);
    await expect(split(page)).toHaveCount(0);
  });

  test('genişlik değişince aynı kayıt ve taslak korunur', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openRecord(page);
    const title = record(page).getByRole('textbox', { name: /Örnek başlık/ });
    await title.fill('Örnek taslak');
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(split(page)).toHaveAttribute('data-record-layout', 'page');
    await expect(title).toHaveValue('Örnek taslak');
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(split(page)).toHaveAttribute('data-record-layout', 'side');
    await expect(title).toHaveValue('Örnek taslak');
  });

  test('%200 metinde yan panel sayfayı yatay taşırmaz', async ({ page }) => {
    await openRecord(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(record(page).getByRole('textbox', { name: /Örnek başlık/ })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test('yan listede satırın boş yüzeyi kaydı yanda açar, odak kayda geçer', async ({ page }) => {
    skipNarrow(page);
    await openRecord(page);
    await pressRow(page, 'ORNEK-0002');
    await expect.poll(() => address(page)).toBe(`${LIST}/ORNEK-0002${QUERY}`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(title(page)).toHaveValue('Örnek veri 2');
    await expect(record(page)).toBeFocused();
  });

  test('klavyeyle açılan kayda tek adımda ulaşılır, bölgelerin adı vardır', async ({ page }) => {
    skipNarrow(page);
    await openRecord(page);
    await list(page).getByRole('link', { name: 'ORNEK-0002' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'ORNEK-0002', exact: true })).toBeFocused();
    await expect(page.getByRole('region', { name: 'Kayıtlar', exact: true })).toBeVisible();
    // Safari's Tab key passes over links, so the next stop is a control of the record in each browser.
    await page.keyboard.press('Tab');
    await expect(record(page).locator(':focus')).toHaveCount(1);
  });

  test('kaydedilmemiş taslak varken yan liste, Kapat ve Geri önce sorar', async ({ page }) => {
    skipNarrow(page);
    await page.goto(`${LIST}${QUERY}`);
    await page.getByRole('link', { name: 'ORNEK-0003' }).first().click(FIRST_LOAD);
    await expect(title(page)).toHaveValue('Örnek veri 3', FIRST_LOAD);
    await title(page).fill('Örnek taslak');
    const here = `${LIST}/ORNEK-0003${QUERY}`;
    const stay = record(page).getByRole('button', { name: 'Düzenlemeye devam edin' });

    await pressRow(page, 'ORNEK-0002');
    await expect(stay).toBeFocused();
    await expect(stay).toBeInViewport();
    await stay.click();

    await record(page).getByRole('link', { name: 'Kapat' }).click();
    await stay.click();
    await page.goBack();
    await expect(stay).toBeVisible();
    expect(address(page)).toBe(here);
    await stay.click();
    await expect(title(page)).toHaveValue('Örnek taslak');

    await page.goBack();
    await record(page).getByRole('button', { name: 'Değişiklikleri silin' }).click();
    await expect.poll(() => address(page)).toBe(`${LIST}${QUERY}`);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`açık kayıt yan listede renkten bağımsız işaretlidir (${scheme})`, async ({ page }) => {
      skipNarrow(page);
      await page.emulateMedia({ colorScheme: scheme });
      await openRecord(page);
      const look = (name: string) =>
        list(page)
          .getByRole('link', { name })
          .evaluate((link) => {
            const row = link.closest('li, tr') ?? link;
            const mark = getComputedStyle(link, '::before').content;
            return {
              mark: mark !== 'none' && mark !== 'normal',
              weight: Number(getComputedStyle(link).fontWeight),
              surface: getComputedStyle(row).backgroundColor,
              edge: getComputedStyle(row).borderInlineStartWidth,
            };
          });
      const open = await look('ORNEK-0003');
      const other = await look('ORNEK-0002');
      expect(open.mark).toBe(true);
      expect(other.mark).toBe(false);
      expect(open.weight).toBeGreaterThan(other.weight);
      expect(open.surface).not.toBe(other.surface);
      expect(open.edge).toBe('0px');
    });
  }

  test('iki sütun yalnız ikisi de sığınca açılır, taslak yerinde kalır', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openRecord(page);
    await title(page).fill('Örnek taslak');
    let sides = 0;
    for (const width of [1440, 1280, 1180, 1100, 1024, 900, 800, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      // The layout follows the measured box one frame later.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      await expect(title(page)).toHaveValue('Örnek taslak');
      if ((await split(page).getAttribute('data-record-layout')) === 'side') {
        sides += 1;
        expect((await list(page).boundingBox())?.width).toBeGreaterThanOrEqual(340);
        expect((await record(page).boundingBox())?.width).toBeGreaterThanOrEqual(500);
      }
      if (width === 768) await expect(list(page)).toBeHidden();
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
    }
    expect(sides).toBeGreaterThanOrEqual(2);
  });

  test('asistan paneli yer daraltınca kayıt tam sayfa olur, taslak kalır', async ({ page }) => {
    skipNarrow(page);
    await openRecord(page);
    await expect(split(page)).toHaveAttribute('data-record-layout', 'side');
    await title(page).fill('Örnek taslak');
    await page
      .getByRole('button', { name: /Asistan/ })
      .first()
      .click();
    await expect(split(page)).toHaveAttribute('data-record-layout', 'page');
    await expect(title(page)).toHaveValue('Örnek taslak');
  });

  test('listenin sonundaki kayıt yan listede görünür, Kapat odağı o satıra verir', async ({
    page,
  }) => {
    skipNarrow(page);
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.goto(`${LIST}${QUERY}`);
    const last = page.locator('.collection-record-link').last();
    await expect(last).toBeVisible(FIRST_LOAD);
    const name = (await last.textContent()) ?? '';
    await last.focus();
    await page.keyboard.press('Enter');
    const row = list(page).getByRole('link', { name });
    await expect(row).toHaveAttribute('aria-current', 'page');
    await expect(row).toBeInViewport();
    await expect(record(page)).toBeFocused();
    await record(page).getByRole('link', { name: 'Kapat' }).focus();
    await page.keyboard.press('Enter');
    await expect(split(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name })).toBeFocused();
    await expect(page.getByRole('link', { name })).toBeInViewport();
  });

  test('sekme adı yan liste açıkken yalnız kaydı yazar', async ({ page }) => {
    await openRecord(page);
    await expect(page).toHaveTitle('ORNEK-0003 - Örnek Kayıt - corecore');
    if ((await list(page).count()) === 0) return;
    await list(page).getByRole('link', { name: 'ORNEK-0002' }).click();
    await expect(page).toHaveTitle('ORNEK-0002 - Örnek Kayıt - corecore');
    await record(page).getByRole('link', { name: 'Kapat' }).click();
    await expect(page).toHaveTitle('Örnek Kayıt - corecore');
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`açık satırın bağlantısı her durumda 4,5:1 kontrast verir (${scheme})`, async ({
      page,
    }) => {
      skipNarrow(page);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await openRecord(page);
      const link = list(page).getByRole('link', { name: 'ORNEK-0003' });
      await expect(link).toHaveAttribute('aria-current', 'page');
      const ratio = () =>
        link.evaluate((element) => {
          // A canvas pixel gives the drawn colour, with any transparency mixed into the row surface.
          const context = document.createElement('canvas').getContext('2d', {
            willReadFrequently: true,
          });
          if (!context) return 0;
          const paint = (color: string) => {
            context.fillStyle = color;
            context.fillRect(0, 0, 1, 1);
            const [r = 0, g = 0, b = 0] = [...context.getImageData(0, 0, 1, 1).data].map(
              (value) => {
                const part = value / 255;
                return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
              },
            );
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const surface = paint(
            getComputedStyle(element.closest('li, tr') ?? element).backgroundColor,
          );
          const text = paint(getComputedStyle(element).color);
          return (Math.max(surface, text) + 0.05) / (Math.min(surface, text) + 0.05);
        });
      // The colour change may still be running, so the lowest value of a short time counts.
      const settled = async () => {
        await page.waitForTimeout(400);
        return ratio();
      };
      expect(await settled()).toBeGreaterThanOrEqual(4.5);
      await link.hover();
      expect(await settled()).toBeGreaterThanOrEqual(4.5);
      await page.mouse.down();
      expect(await settled()).toBeGreaterThanOrEqual(4.5);
      await page.mouse.up();
    });
  }

  test('kaydedince yan listedeki satır yenilenir, seçim ve kaydırma yeri kalır', async ({
    page,
  }) => {
    skipNarrow(page);
    await page.goto(`${LIST}/ORNEK-0012${QUERY}`);
    await expect(title(page)).toHaveValue('Örnek veri 12', FIRST_LOAD);
    await list(page).getByRole('button', { name: 'Seç', exact: true }).click();
    const box = list(page).getByRole('checkbox', { name: /ORNEK-0011/ });
    await box.check();
    const row = list(page).locator('li', { hasText: 'ORNEK-0012' });
    await row.scrollIntoViewIfNeeded();
    const before = await row.boundingBox();
    await title(page).fill('Yeni örnek başlık');
    await page.getByRole('button', { name: 'Kaydet' }).click();
    await expect(row).toContainText('Yeni örnek başlık');
    await expect(box).toBeChecked();
    expect((await row.boundingBox())?.y).toBe(before?.y);
    await expect(record(page).getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('açık kayıt yan listeden silinince kayıt bölümü kaydın bulunmadığını söyler', async ({
    page,
  }) => {
    skipNarrow(page);
    await openRecord(page);
    await list(page).getByRole('button', { name: 'Seç', exact: true }).click();
    await list(page)
      .getByRole('checkbox', { name: /ORNEK-0003/ })
      .check();
    await list(page).getByRole('button', { name: 'Seçilenleri sil' }).click();
    await list(page).locator('.collection-preview').getByRole('checkbox').check();
    await list(page).locator('.collection-preview-actions button').first().click();
    await expect(list(page).getByRole('link', { name: 'ORNEK-0003' })).toHaveCount(0);
    await expect(title(page)).toHaveCount(0);
    await expect(record(page)).toContainText('İstenen kayıt bulunamadı');
    await expect(list(page).locator('.collection-bulk-status')).toContainText('1');
    await record(page).getByRole('link', { name: 'Kapat' }).click();
    await expect.poll(() => address(page)).toBe(`${LIST}${QUERY}`);
  });

  for (const [width, height] of [
    [320, 568],
    [844, 390],
  ] as const) {
    test(`taslak sorusu formu kapatmaz, Kaydet sonrası istenen yere gidilir (${width}x${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(`${LIST}${QUERY}`);
      await page.getByRole('link', { name: 'ORNEK-0003' }).first().click(FIRST_LOAD);
      await title(page).fill('Örnek taslak');
      // The question comes while the reader is at the end of the form.
      await record(page)
        .locator('form')
        .evaluate((form) => form.scrollIntoView({ block: 'end' }));
      await page.goBack();
      const stay = record(page).getByRole('button', { name: 'Düzenlemeye devam edin' });
      const drop = record(page).getByRole('button', { name: 'Değişiklikleri silin' });
      // `ratio` does not see a bar above the button, so the point near the lower edge is checked too.
      for (const button of [stay, drop]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        await expect
          .poll(() =>
            button.evaluate((element) => {
              const box = element.getBoundingClientRect();
              return element.contains(document.elementFromPoint(box.x + 20, box.bottom - 4));
            }),
          )
          .toBe(true);
      }
      // Only the question has buttons that answer it.
      await expect(record(page).getByRole('button', { name: 'Vazgeç', exact: true })).toBeHidden();
      // The form is still reachable: nothing stays fixed above it.
      await expect(record(page).locator('.rv-header')).toHaveCSS('position', 'static');
      // With larger text the buttons wrap inside the question.
      const large = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const ask = await record(page).locator('.rv-unsaved-guard').boundingBox();
      const wide = await stay.boundingBox();
      expect((wide?.x ?? 0) + (wide?.width ?? 0)).toBeLessThan(
        (ask?.x ?? 0) + (ask?.width ?? 0) - 8,
      );
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      await large.evaluate((style) => (style as HTMLElement).remove());
      await record(page).getByRole('button', { name: 'Kaydet' }).click();
      await expect.poll(() => address(page)).toBe(`${LIST}${QUERY}`);
    });
  }

  for (const fail of [false, true]) {
    test(`kayıt sürerken soru çıkmaz, ${fail ? 'hata olunca kişi kayıtta kalır' : 'başarılı olunca geçilir'}`, async ({
      page,
    }) => {
      await slowSave(page, fail);
      await openRecord(page);
      await title(page).fill('Örnek taslak');
      const stay = record(page).getByRole('button', { name: 'Düzenlemeye devam edin' });
      await record(page).getByRole('button', { name: 'Kaydet' }).click();
      await record(page).getByRole('link', { name: 'Kapat' }).click();
      await page.waitForTimeout(700);
      await expect(stay).toHaveCount(0);
      expect(address(page)).toBe(`${LIST}/ORNEK-0003${QUERY}`);
      if (!fail) {
        await expect.poll(() => address(page)).toBe(`${LIST}${QUERY}`);
        await expect(page.getByText('Örnek taslak').first()).toBeVisible();
        return;
      }
      await expect(record(page).getByRole('alert').first()).toBeVisible();
      await expect(stay).toHaveCount(0);
      await expect(title(page)).toHaveValue('Örnek taslak');
      expect(address(page)).toBe(`${LIST}/ORNEK-0003${QUERY}`);
      // The failed save does not lock the page: the next move asks, and a failed save ends the question.
      await record(page).getByRole('link', { name: 'Kapat' }).click();
      await expect(stay).toBeFocused();
      await record(page).getByRole('button', { name: 'Kaydet' }).click();
      await expect(stay).toHaveCount(0);
      await page.waitForTimeout(2500);
      await expect(stay).toHaveCount(0);
      await expect(title(page)).toHaveValue('Örnek taslak');
      await record(page).getByRole('link', { name: 'Kapat' }).click();
      await record(page).getByRole('button', { name: 'Değişiklikleri silin' }).click();
      await expect.poll(() => address(page)).toBe(`${LIST}${QUERY}`);
    });
  }

  for (const [width, height] of [
    [320, 568],
    [768, 1024],
  ] as const) {
    test(`Kapat her genişlikte sorguyla listeye döner, taslakta önce sorar (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openRecord(page);
      const close = record(page).getByRole('link', { name: 'Kapat' });
      await expect(close).toHaveAttribute('href', `${LIST}${QUERY}`);
      await title(page).fill('Örnek taslak');
      await close.click();
      await expect(
        record(page).getByRole('button', { name: 'Düzenlemeye devam edin' }),
      ).toBeFocused();
      await record(page).getByRole('button', { name: 'Değişiklikleri silin' }).click();
      await expect.poll(() => address(page)).toBe(`${LIST}${QUERY}`);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
    });
  }

  test('yer daralınca yan listenin seçimi ve yazılmış araması kalır, odak kayda geçer', async ({
    page,
  }) => {
    skipNarrow(page);
    await openRecord(page);
    await list(page).getByRole('button', { name: 'Seç', exact: true }).click();
    await list(page)
      .getByRole('checkbox', { name: /ORNEK-0004/ })
      .check();
    await list(page)
      .getByRole('button', { name: /Süzgeç/ })
      .click();
    const search = list(page).getByRole('textbox', { name: 'Kayıt ara' });
    await search.fill('yarım');
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(list(page)).toBeHidden();
    await expect(record(page)).toBeFocused();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(search).toHaveValue('yarım');
    await expect(list(page).getByRole('checkbox', { name: /ORNEK-0004/ })).toBeChecked();
    await expect(list(page).getByRole('link', { name: 'ORNEK-0003' })).toBeInViewport();
  });

  test('dar ekranda hiç açılmayan liste yüklenmez', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openRecord(page);
    await expect(list(page)).toHaveCount(0);
  });

  test('yan listedeki bağlantının açıklaması kaydın başlığıdır', async ({ page }) => {
    skipNarrow(page);
    await openRecord(page);
    await expect(list(page).getByRole('link', { name: 'ORNEK-0002' })).toHaveAccessibleDescription(
      'Örnek veri 2',
    );
  });

  for (const open of ['Asistan', 'Menü', 'Yardım']) {
    test(`telefonda ${open} açıkken Geri soruyu ulaşılır açar`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${LIST}${QUERY}`);
      await page.getByRole('link', { name: 'ORNEK-0003' }).first().click(FIRST_LOAD);
      await title(page).fill('Örnek taslak');
      await page.getByRole('button', { name: open, exact: true }).last().click();
      await expect(page.locator('.shell-main')).toHaveAttribute('inert');
      await page.goBack();
      const stay = record(page).getByRole('button', { name: 'Düzenlemeye devam edin' });
      await expect(stay).toBeFocused();
      await stay.click();
      await expect(title(page)).toHaveValue('Örnek taslak');
    });
  }

  test('telefonda menü bağlantısı da soruyu ulaşılır açar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openRecord(page);
    await title(page).fill('Örnek taslak');
    await page.getByRole('button', { name: 'Menü', exact: true }).click();
    await page.locator('#shell-drawer').getByRole('link', { name: 'AI Studio' }).click();
    await expect(
      record(page).getByRole('button', { name: 'Düzenlemeye devam edin' }),
    ).toBeFocused();
  });
});
