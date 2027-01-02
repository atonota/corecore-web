// High contrast mode replaces every author colour. The chosen mode of the command box must still
// differ from the others, by a filled ground and by a mark that does not depend on colour (WCAG 1.4.1).
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../tests/setup/playwright-fixtures';

const command = (page: Page) => page.getByRole('region', { name: 'Komut alanı' });

async function openCommand(page: Page, width: number) {
  if (width === 1280)
    await page.addInitScript(() => localStorage.setItem('atonota.shell.sidebar', 'rail'));
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/_demo/shell');
  await expect(page.locator('#main h1').first()).toBeVisible();
  if (width === 1280) {
    await expect(page.locator('.shell-sb[data-wide="ready"]')).toBeVisible();
    // The focus alone opens this flyout.
    await page.getByRole('button', { name: 'Komut alanı', exact: true }).focus();
  } else await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
  await expect(command(page)).toBeVisible();
}

/** The look of one choice. `system` turns a system colour name into the value of this theme. */
const look = (item: Locator) =>
  item.evaluate((el) => {
    const probe = document.createElement('i');
    probe.style.forcedColorAdjust = 'none';
    document.body.append(probe);
    const system = (name: string) => {
      probe.style.color = name;
      return getComputedStyle(probe).color;
    };
    const own = getComputedStyle(el);
    const label = el.querySelector('.ant-segmented-item-label') ?? el;
    // The place inside the control. The menu itself may still slide in.
    const box = el.getBoundingClientRect();
    const all = (el.closest('.ant-segmented') ?? el).getBoundingClientRect();
    const result = {
      ground: own.backgroundColor,
      text: getComputedStyle(label).color,
      mark: own.backgroundImage !== 'none',
      outline: `${own.outlineStyle} ${own.outlineWidth} ${own.outlineColor}`,
      box: [box.x - all.x, box.y - all.y, box.width, box.height].map(
        (n) => Math.round(n * 10) / 10,
      ),
      highlight: system('Highlight'),
      highlightText: system('HighlightText'),
      canvasText: system('CanvasText'),
      gray: system('GrayText'),
    };
    probe.remove();
    return result;
  });

test.describe('yüksek kontrastta seçili kip', () => {
  test.beforeEach(({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'yüksek kontrast yalnız Chromium ile denenir');
    test.skip(page.viewportSize()?.width !== 320, 'boyutu test kendisi değiştirir');
  });

  for (const width of [320, 1280])
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`${width} px, ${colorScheme}: seçili kip zemin, yazı ve işaretle ayrılır`, async ({
        page,
      }) => {
        await page.emulateMedia({ forcedColors: 'active', colorScheme });
        await openCommand(page, width);
        const items = command(page).locator('.ant-segmented-item');
        const radios = command(page).getByRole('radio');
        await expect(items).toHaveCount(3);
        const places = await Promise.all(
          [0, 1, 2].map(async (i) => (await look(items.nth(i))).box),
        );

        for (const chosen of [0, 1, 2]) {
          await items.nth(chosen).click();
          await expect(radios.nth(chosen)).toBeChecked();
          await expect(items.nth(chosen)).toHaveClass(/ant-segmented-item-selected/);
          for (const i of [0, 1, 2]) {
            const now = await look(items.nth(i));
            expect(now.box, 'seçim yerleşimi kaydırmaz').toEqual(places[i]);
            expect(now.mark, `${i}. kipin işareti`).toBe(i === chosen);
            if (i === chosen) {
              expect(now.ground).toBe(now.highlight);
              expect(now.text).toBe(now.highlightText);
            } else {
              expect(now.ground).not.toBe(now.highlight);
              expect(now.text).toBe(now.canvasText);
              await expect(radios.nth(i)).not.toBeChecked();
            }
            expect(now.outline, 'fare odak çizgisi açmaz').toMatch(/^none/);
          }
        }

        // Keyboard: the arrow moves both the choice and the focus line.
        await page.keyboard.press('Tab');
        await radios.nth(2).focus();
        await page.keyboard.press('ArrowRight');
        await expect(radios.nth(0)).toBeChecked();
        await expect(items.nth(0)).toHaveClass(/ant-segmented-item-selected/);
        const focused = await look(items.nth(0));
        expect(focused.ground).toBe(focused.highlight);
        expect(focused.outline).toBe(`solid 2px ${focused.canvasText}`);
        expect(focused.box).toEqual(places[0]);
        // A strip of the page ground parts the line from the fill.
        expect(await items.nth(0).evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(
          /0px 0px 0px 2px inset/,
        );
        expect((await look(items.nth(1))).outline).toMatch(/^none/);
      });
    }

  test('dokunmatik ekranda dokunma katmanı seçili öğeyi örtmez', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/_demo/shell');
    // The touch layer is a `::before` box over the whole item. It exists only with a coarse pointer.
    expect(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)).toBe(true);
    const layers = (box: string) =>
      page.locator(`${box} .ant-segmented-item`).evaluateAll((els) =>
        els.map((el) => {
          const layer = getComputedStyle(el, '::before');
          return [layer.position, layer.backgroundColor];
        }),
      );
    await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
    await expect(command(page)).toBeVisible();
    for (const box of ['.shell-cmd-box', '.shell-hd-vsw']) {
      const found = await layers(box);
      expect(found.length, box).toBeGreaterThan(1);
      for (const [position, ground] of found) {
        expect(position).toBe('absolute');
        // High contrast mode may report clear white in place of clear black.
        expect(ground).toMatch(/, 0\)$/);
      }
    }
  });

  test('çalışma alanı listesinde açık alan işaretlidir', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/_demo/shell');
    await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
    await expect(command(page)).toBeVisible();
    await page.locator('.shell-ws').first().press('Enter');
    const rows = page.locator('.ant-dropdown-menu-item');
    await expect(rows.first()).toBeVisible();
    const looks = await Promise.all((await rows.all()).map((row) => look(row)));
    expect(looks.length).toBeGreaterThan(1);
    expect(looks.filter((row) => row.mark && row.ground === row.highlight)).toHaveLength(1);
  });

  for (const [by, keyboard] of [
    ['klavyeyle', true],
    ['fareyle', false],
  ] as const)
    test(`${by} açılan listede okla gelinen satır belli olur`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
      await page.goto('/_demo/controls');
      const row = page.getByTestId('row-middle');
      const field = row.getByRole('combobox');
      const popup = page.locator('.atonota-select-popup:not(.ant-select-dropdown-hidden)');
      await expect(field).toBeVisible();
      if (keyboard) {
        await page.keyboard.press('Tab');
        await field.focus();
        await page.keyboard.press('ArrowDown');
      } else await row.locator('.ant-select-selector').click();
      await expect(popup).toBeVisible();
      await expect(popup).not.toHaveClass(/\batonota-popup-motion-(appear|enter)\b/);
      const active = popup.locator('.ant-select-item-option-active');
      const chosen = popup.locator('.ant-select-item-option-selected');
      const read = async (item: Locator) => ({
        ...(await look(item)),
        line: await item.evaluate((el) => getComputedStyle(el).textDecorationLine),
      });
      // The list opens on the chosen row. The arrow leaves it.
      await expect(active).toHaveText('Açık');
      const outline = keyboard ? /^solid 2px/ : /^none/;
      const both = await read(active);
      expect(both).toMatchObject({ mark: true, ground: both.highlight, line: 'underline' });
      expect(both.outline).toMatch(outline);

      await page.keyboard.press('ArrowDown');
      await expect(active).toHaveText('Kapalı');
      const now = await read(active);
      expect(now).toMatchObject({ mark: false, line: 'underline' });
      expect(now.outline).toMatch(outline);
      const kept = await read(chosen);
      expect(kept).toMatchObject({ mark: true, ground: kept.highlight, line: 'none' });
      expect(kept.outline).toMatch(/^none/);
    });

  test('sohbet listesinde açık sohbet belli olur', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto('/panel/ai');
    await page.getByRole('button', { name: 'Sohbetleri aç' }).click();
    const list = page.getByRole('navigation', { name: 'Sohbetler' });
    await list.getByRole('button', { name: 'Yeni sohbet' }).first().click();
    if (!(await list.isVisible()))
      await page.getByRole('button', { name: 'Sohbetleri aç' }).click();
    await expect(list).toBeVisible();
    await expect(list.locator('.ant-conversations-item')).not.toHaveCount(1);
    const rows = list.locator('.ant-conversations-item');
    expect(await rows.count()).toBeGreaterThan(1);
    const looks = await Promise.all((await rows.all()).map((item) => look(item)));
    expect(looks.filter((item) => item.mark && item.ground === item.highlight)).toHaveLength(1);
  });

  test('anahtarın gövdesi ve düğmesi görünür', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/_demo/controls');
    const control = page.locator('.ant-switch:not(.ant-switch-disabled)').first();
    const read = () =>
      control.evaluate((el) => {
        const handle = el.querySelector('.ant-switch-handle') ?? el;
        return {
          edge: getComputedStyle(el).boxShadow,
          body: getComputedStyle(el).backgroundColor,
          handle: getComputedStyle(handle, '::before').backgroundColor,
        };
      });
    for (const _ of [0, 1]) {
      const now = await read();
      expect(now.edge).toMatch(/inset/);
      expect(now.handle).not.toBe(now.body);
      await control.click();
    }
  });

  test('açık ve kilitli anahtarın yazısı okunur', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/_demo/controls');
    const control = page.locator('.ant-switch').first();
    if ((await control.getAttribute('aria-checked')) !== 'true') await control.click();
    await expect(control).toHaveAttribute('aria-checked', 'true');
    const on = await look(control);
    await expect.poll(async () => (await look(control)).ground).toBe(on.highlight);
    // The library adds the same class to a locked control.
    await control.evaluate((el) => el.classList.add('ant-switch-disabled'));
    const text = control.locator('.ant-switch-inner-checked');
    await expect.poll(async () => (await look(text)).text).toBe(on.gray);
    expect((await look(control)).ground).not.toBe(on.gray);
  });

  test('açık sohbette odak satırda değil, düğmede görünür', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto('/panel/ai');
    const list = page.getByRole('navigation', { name: 'Sohbetler' });
    await expect(page.locator('.ai-studio, .ai-scope').first()).toBeVisible();
    if (!(await list.isVisible()))
      await page.getByRole('button', { name: 'Sohbetleri aç' }).click();
    const row = list.locator('.ant-conversations-item-active');
    await expect(row).toBeVisible();
    await page.keyboard.press('Tab');
    for (const button of await row.getByRole('button').all()) {
      await button.focus();
      expect((await look(row)).outline).toMatch(/^none/);
      const now = await look(button);
      expect(now.outline).toBe(`solid 2px ${now.highlightText}`);
      await expect(button).toHaveCSS('box-shadow', 'none');
    }

    // The library's label cuts off everything outside the button, so the line must be inside.
    const name = row.locator('.ai-conv-open');
    await name.focus();
    expect(
      await name.evaluate((el) => {
        const own = getComputedStyle(el);
        return parseFloat(own.outlineOffset) + parseFloat(own.outlineWidth);
      }),
    ).toBeLessThanOrEqual(0);
  });

  test('açılır menüde odak çizgisi kesilmez', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto('/_demo/controls');
    const open = page.getByRole('button', { name: 'selectable' });
    await expect(open).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.locator('html')).toHaveAttribute('data-focus-mode', 'keyboard');
    await open.focus();
    await page.keyboard.press('Enter');
    const items = page.locator('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item');
    await expect(items.first()).toBeVisible();
    for (const chosen of [false, true]) {
      const item = items.first();
      await item.evaluate(
        (el, on) => el.classList.toggle('ant-dropdown-menu-item-selected', on),
        chosen,
      );
      await item.focus();
      const now = await look(item);
      expect(now.outline).toBe(`solid 2px ${now.canvasText}`);
      await expect(item).toHaveCSS('outline-offset', '-2px');
      expect(now.mark).toBe(chosen);
    }
  });

  test('puan alanında dolu ve boş yıldız ayrılır', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await visit(page, HARNESS);
    const fill = (star: Locator) => star.evaluate((el) => getComputedStyle(el).fill);
    const rate = page.locator('.ant-rate').first();
    await expect(rate).toBeAttached();
    const full = rate.locator('.ant-rate-star-full .ant-rate-star-second svg').first();
    const empty = rate.locator('.ant-rate-star-zero .ant-rate-star-second svg').first();
    await rate.locator('.ant-rate-star').nth(2).locator('.ant-rate-star-second').click();
    await expect(full).toBeAttached();
    const now = await look(rate);
    expect(await fill(full)).toBe(now.canvasText);
    expect(await fill(empty)).not.toBe(now.canvasText);
    expect(await empty.evaluate((el) => getComputedStyle(el).stroke)).toBe(now.canvasText);
  });

  for (const forcedColors of ['none', 'active'] as const)
    test(`yarım yıldız tam boyda çizilir, forced-colors ${forcedColors}`, async ({ page }) => {
      await page.emulateMedia({ forcedColors });
      await visit(page, HARNESS);
      const third = page.locator('.ant-rate').first().locator('.ant-rate-star').nth(2);
      await third.locator('.ant-rate-star-first').click({ position: { x: 2, y: 8 } });
      await expect(third).toHaveClass(/ant-rate-star-half/);
      const width = (part: string) =>
        third.locator(`${part} svg`).evaluate((el) => getComputedStyle(el).width);
      expect(await width('.ant-rate-star-first')).toBe(await width('.ant-rate-star-second'));
    });

  test('kayıt ekranında her alanın odağı tek çizgiyle görünür', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await visit(page, HARNESS);
    // The shell of the app opens the keyboard mode. This page has no shell.
    await page.evaluate(() => (document.documentElement.dataset['focusMode'] = 'keyboard'));
    await expect(page.locator('.rv-root .ant-rate')).toBeVisible();
    await page.keyboard.press('Tab');
    const { canvasText } = await look(page.locator('.rv-root').first());
    const seen = await page
      .locator('.rv-root')
      .first()
      .evaluate(async (root) => {
        const kinds = new Set<string>();
        const found: string[] = [];
        for (const el of root.querySelectorAll<HTMLElement>(
          'input, textarea, button, a[href], [tabindex="0"], [role="radio"]',
        )) {
          el.focus();
          if (document.activeElement !== el) continue;
          // The Select adds its focus class one draw later.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const box =
            el.closest(
              '.ant-select, .ant-checkbox-wrapper, .ant-input-number, .ant-input-affix-wrapper, .ant-segmented-item, .ant-rate-star',
            ) ?? el;
          // The library fades the colour of the line.
          for (const fade of box.getAnimations({ subtree: true })) fade.finish();
          kinds.add(box.className.split(' ')[0] || el.tagName);
          const near = new Set<Element>([box, ...box.querySelectorAll('*')]);
          for (let at: Element | null = box; at && at !== root; at = at.parentElement) near.add(at);
          const lines = [...near]
            .map((at) => getComputedStyle(at))
            // A clear native input lies over the drawn control.
            .filter((own) => own.outlineStyle !== 'none' && own.outlineWidth !== '0px')
            .filter((own) => own.opacity !== '0')
            .map((own) => `${own.outlineStyle} ${own.outlineWidth} ${own.outlineColor}`);
          found.push(`${el.tagName} ${el.className}: ${lines.join(' + ')}`);
        }
        return { kinds: [...kinds], found };
      });
    expect(seen.kinds).toEqual(
      expect.arrayContaining([
        'ant-btn',
        'ant-checkbox-wrapper',
        'ant-input',
        'ant-input-number',
        'ant-rate-star',
        'ant-segmented-item',
        'ant-select',
      ]),
    );
    expect(seen.found.filter((line) => !line.endsWith(`: solid 2px ${canvasText}`))).toEqual([]);
  });

  test('tümünü seç kutusunun kısmi durumu görünür', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/_demo/controls');
    const box = page.locator('.ant-checkbox').first();
    await box.evaluate((el) => el.classList.add('ant-checkbox-indeterminate'));
    const sign = () =>
      box
        .locator('.ant-checkbox-inner')
        .evaluate((el) => getComputedStyle(el, '::after').backgroundColor);
    const { canvasText } = await look(box);
    await expect.poll(sign).toBe(canvasText);
  });

  test('devre dışı seçenek soluk sistem rengini alır', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openCommand(page, 320);
    const items = command(page).locator('.ant-segmented-item');
    await items.evaluateAll((els) =>
      els.slice(0, 2).forEach((el) => el.classList.add('ant-segmented-item-disabled')),
    );
    const chosen = await look(items.nth(0));
    expect(chosen.ground).toBe(chosen.gray);
    expect(chosen.mark).toBe(true);
    // The library fades the text colour.
    await expect
      .poll(async () => {
        const now = await look(items.nth(1));
        return now.text === now.gray;
      })
      .toBe(true);
    const other = await look(items.nth(1));
    expect(other.text).toBe(other.gray);
    expect(other.mark).toBe(false);
  });

  test('normal temada seçili kipte yüksek kontrast işareti yoktur', async ({ page }) => {
    await openCommand(page, 320);
    expect((await look(command(page).locator('.ant-segmented-item').first())).mark).toBe(false);
  });
});

const RECORDS = `/ornek/${encodeURIComponent('örnek-kayıt')}`;
const HARNESS = '/src/views/record/harness/';

/** The harness pages stand alone without the shared style of the app. The test adds the same output. */
const SHARED_STYLE = fileURLToPath(
  new URL('../../design/__fixtures__/design-css.before.css', import.meta.url),
);
async function visit(page: Page, path: string) {
  await page.goto(path);
  if (path.startsWith('/src/')) await page.addStyleTag({ path: SHARED_STYLE });
}

/** Every place that marks an open page, a pressed button or a chosen option with a ground colour. */
const places: {
  name: string;
  path: string;
  chosen: string;
  other: string;
  state: [string, string] | 'checked';
  widths?: number[];
  rail?: boolean;
  open?: (page: Page) => Promise<unknown>;
}[] = [
  {
    name: 'yan menüde açık sayfa',
    path: '/administration',
    chosen: '.shell-item[aria-current="page"]',
    other: '.shell-item:not([aria-current="page"])',
    state: ['aria-current', 'page'],
    open: async (page) => {
      if (page.viewportSize()?.width === 320)
        await page.getByRole('button', { name: 'Menüyü aç' }).press('Enter');
    },
  },
  {
    name: 'dar menüde açık sayfa',
    path: '/administration',
    chosen: '.shell-item[aria-current="page"]',
    other: '.shell-item:not([aria-current="page"])',
    state: ['aria-current', 'page'],
    widths: [1280],
    rail: true,
  },
  {
    name: 'alt çubukta açık sayfa',
    path: '/',
    chosen: '.shell-bar-item[aria-current="page"]',
    other: 'a.shell-bar-item:not([aria-current])',
    state: ['aria-current', 'page'],
    widths: [320],
  },
  {
    name: 'düğme görünümlü seçenek',
    path: '/_demo/controls',
    chosen: '.ant-radio-button-wrapper:has(:checked)',
    other: '.ant-radio-button-wrapper:not(:has(:checked))',
    state: 'checked',
  },
  {
    name: 'asistanın kipi',
    path: '/panel/ai',
    chosen: '.ai-mode .ant-radio-button-wrapper:has(:checked)',
    other: '.ai-mode .ant-radio-button-wrapper:not(:has(:checked))',
    state: 'checked',
  },
  {
    name: 'yan panelin kipi',
    // The product shell shows the conductor chat (CW-P53). The harness page keeps the sample flow.
    path: '/src/shell/harness/?yol=/',
    chosen: '.shell-assist-mode:has(:checked)',
    other: '.shell-assist-mode:not(:has(:checked))',
    state: 'checked',
    widths: [1280],
    open: (page) => page.locator('.shell-assist-btn').first().click(),
  },
  {
    name: 'listenin kayıtlı görünümü',
    path: '/src/views/collection/preview/',
    chosen: '.collection-saved-option:has(:checked)',
    other: '.collection-saved-option:not(:has(:checked))',
    state: 'checked',
  },
  {
    name: 'listenin basılı "Seç" düğmesi',
    path: RECORDS,
    chosen: '.collection-button[aria-pressed="true"]',
    other: '.collection-button[aria-pressed="false"]',
    state: ['aria-pressed', 'true'],
    widths: [1280],
    open: async (page) => {
      const button = page.locator('.collection-button[aria-pressed]');
      expect((await look(button)).mark).toBe(false);
      await button.click();
    },
  },
];

/** Colours and grounds of everything drawn inside the item. */
const inner = (item: Locator) =>
  item.evaluate((el) =>
    [...el.querySelectorAll('*')]
      .filter((node) => !(node instanceof HTMLInputElement) && node.getClientRects().length > 0)
      .map((node) => [getComputedStyle(node).color, getComputedStyle(node).backgroundColor]),
  );

const size = (item: Locator) =>
  item.evaluate((el: HTMLElement) => [
    el.offsetLeft,
    el.offsetTop,
    el.offsetWidth,
    el.offsetHeight,
  ]);

test.describe('yüksek kontrastta seçili olan her yer', () => {
  test.beforeEach(({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'yüksek kontrast yalnız Chromium ile denenir');
    test.skip(page.viewportSize()?.width !== 320, 'boyutu test kendisi değiştirir');
  });

  for (const place of places)
    for (const width of place.widths ?? [320, 1280])
      for (const colorScheme of ['light', 'dark'] as const)
        test(`${place.name}, ${width} px, ${colorScheme}`, async ({ page }) => {
          if (place.rail)
            await page.addInitScript(() => localStorage.setItem('atonota.shell.sidebar', 'rail'));
          await page.emulateMedia({ forcedColors: 'active', colorScheme, reducedMotion: 'reduce' });
          await page.setViewportSize({ width, height: 800 });
          await visit(page, place.path);
          await expect(page.locator(place.other).first()).toBeAttached();
          await place.open?.(page);
          const chosen = page.locator(place.chosen).filter({ visible: true }).first();
          await expect(chosen).toBeVisible();

          // The menu may draw its rows again while the page loads. A removed row has no style.
          await expect.poll(async () => (await look(chosen)).ground).not.toBe('');
          const now = await look(chosen);
          expect(now.mark, 'renge bağlı olmayan işaret').toBe(true);
          expect(now.ground).toBe(now.highlight);
          expect(now.text).toBe(now.highlightText);
          for (const [color, ground] of await inner(chosen)) {
            expect(color, 'simge ve sayaç okunur').toBe(now.highlightText);
            expect(ground).toBe('rgba(0, 0, 0, 0)');
          }
          for (const other of await page.locator(place.other).filter({ visible: true }).all()) {
            const plain = await look(other);
            expect(plain.mark).toBe(false);
            expect(plain.ground).not.toBe(now.highlight);
          }
          if (place.state === 'checked') await expect(chosen.getByRole('radio')).toBeChecked();
          else await expect(chosen).toHaveAttribute(...place.state);

          // The focus line stands apart from the choice, and it exists only in keyboard mode.
          expect(now.outline).toMatch(/^none/);
          const before = await size(chosen);
          await page.keyboard.press('Tab');
          await (place.state === 'checked' ? chosen.getByRole('radio') : chosen).focus();
          const focused = await look(chosen);
          expect(focused.outline).toBe(`solid 2px ${focused.canvasText}`);
          expect(focused.ground).toBe(focused.highlight);
          expect(focused.mark).toBe(true);
          expect(await chosen.evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(/inset$/);
          expect(await size(chosen), 'odak yerleşimi kaydırmaz').toEqual(before);

          await page.emulateMedia({ forcedColors: 'none' });
          expect(await size(chosen), 'işaret yerleşimi kaydırmaz').toEqual(before);
          expect((await look(chosen)).mark, 'normal temada işaret yoktur').toBe(false);
        });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`yuvarlak seçenekte nokta görünür, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active', colorScheme, reducedMotion: 'reduce' });
      await page.goto('/_demo/controls');
      const chosen = page.locator('.ant-radio-wrapper:has(:checked)').first();
      await expect(chosen).toBeVisible();
      const dot = await chosen
        .locator('.ant-radio-inner')
        .evaluate((el) => getComputedStyle(el, '::after').backgroundColor);
      expect(dot).toBe((await look(chosen)).canvasText);
    });

    for (const [name, path] of [
      ['yönetim', '/administration'],
      ['kayıt', HARNESS],
    ] as const)
      test(`açık sekmenin kalın çizgisi görünür, ${name}, ${colorScheme}`, async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active', colorScheme, reducedMotion: 'reduce' });
        await visit(page, path);
        const tab = page.getByRole('tab', { selected: true }).first();
        await expect(tab).toBeVisible();
        const bar = await page
          .locator('.ant-tabs-ink-bar')
          .first()
          .evaluate((el) => {
            const own = getComputedStyle(el);
            return { ground: own.backgroundColor, height: el.getBoundingClientRect().height };
          });
        expect(bar.ground).toBe((await look(tab)).canvasText);
        // The line under all tabs is 1 px. The open tab differs by thickness, not by colour.
        expect(bar.height).toBeGreaterThanOrEqual(4);

        if (path !== HARNESS) {
          await page.keyboard.press('Tab');
          await tab.focus();
          const focused = await look(tab);
          expect(focused.outline).toBe(`solid 2px ${focused.canvasText}`);
        }
      });
  }

  test('açık sayfanın satırındaki sayaç okunur', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/administration');
    const open = page.locator('.shell-sb .shell-item[aria-current="page"]');
    // The sample data has no counter on an open page. The test adds the same element.
    await open.evaluate((el) => {
      const badge = document.createElement('span');
      badge.className = 'shell-badge';
      badge.textContent = '3';
      el.append(badge);
    });
    const now = await look(open);
    const badge = await look(open.locator('.shell-badge'));
    expect(badge.text).toBe(now.highlightText);
    expect(badge.ground).toBe('rgba(0, 0, 0, 0)');
  });

  for (const width of [320, 1280])
    test(`sayfa başlığındaki görünüm seçici, ${width} px`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/_demo/shell');
      const box = page.locator('.shell-hd-vsw .ant-segmented');
      const open = box.locator('.ant-segmented-item:has(:checked)');
      await expect(open).toHaveCount(1);
      const now = await look(open);
      expect(now.mark).toBe(true);
      expect(now.ground).toBe(now.highlight);
      for (const [color] of await inner(open)) expect(color).toBe(now.highlightText);
      for (const other of await box.locator('.ant-segmented-item:not(:has(:checked))').all())
        expect((await look(other)).mark).toBe(false);
      await page.keyboard.press('Tab');
      await open.getByRole('radio').focus();
      expect((await look(open)).outline).toBe(`solid 2px ${now.canvasText}`);
    });

  for (const [name, open] of [
    [
      'komut alanı',
      async (page: Page, width: number) => {
        await openCommand(page, width);
        return command(page).locator('.ant-segmented');
      },
    ],
    [
      'kayıt ekranının düzenleyicisi',
      async (page: Page) => {
        await visit(page, HARNESS);
        // The shell of the app opens the keyboard mode. This page has no shell.
        await page.evaluate(() => (document.documentElement.dataset['focusMode'] = 'keyboard'));
        return page.locator('.rv-editor-toolbar .ant-segmented').first();
      },
    ],
  ] as const)
    for (const width of [320, 1280])
      test(`${name}: işaret kayma sırasında da durur, ${width} px`, async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active' });
        await page.setViewportSize({ width, height: 800 });
        const box = await open(page, width);
        await box.scrollIntoViewIfNeeded();
        const items = box.locator('.ant-segmented-item');
        const first = await look(items.nth(0));
        expect(first.ground).toBe(first.highlight);
        // Reads every drawn frame of the slide, not only its end.
        const frames = await box.evaluate(async (el) => {
          const nodes = [...el.querySelectorAll<HTMLElement>('.ant-segmented-item')];
          nodes[1]?.querySelector('input')?.click();
          const seen: { sliding: boolean; marks: boolean[]; texts: string[] }[] = [];
          const start = performance.now();
          while (performance.now() - start < 600) {
            await new Promise(requestAnimationFrame);
            seen.push({
              sliding: !el.querySelector('.ant-segmented-item-selected'),
              marks: nodes.map((node) => getComputedStyle(node).backgroundImage !== 'none'),
              texts: nodes.map(
                (node) =>
                  getComputedStyle(node.querySelector('.ant-segmented-item-label') ?? node).color,
              ),
            });
          }
          return seen.slice(1);
        });
        expect(frames.some((frame) => frame.sliding)).toBe(true);
        for (const frame of frames)
          frame.marks.forEach((mark, i) => {
            expect(mark).toBe(i === 1);
            expect(frame.texts[i]).toBe(i === 1 ? first.highlightText : first.canvasText);
          });
        await page.keyboard.press('Tab');
        await items.nth(1).getByRole('radio').focus();
        const focused = await look(items.nth(1));
        expect(focused.outline).toBe(`solid 2px ${focused.canvasText}`);
      });
});
