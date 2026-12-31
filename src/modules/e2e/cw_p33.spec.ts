import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '../../../tests/setup/playwright-fixtures';
import { MOCK_SCENARIO_KEY } from '../../mocks/scenarios';

async function openMenuIfCompact(page: Page) {
  const button = page.getByRole('button', { name: 'Menüyü aç' });
  if (await button.isVisible()) {
    await button.click();
    await expect(page.getByRole('dialog', { name: 'Menü' })).toBeVisible();
  }
}

async function closeMenuIfCompact(page: Page) {
  const close = page.getByRole('button', { name: 'Menüyü kapat' });
  if (await close.isVisible()) {
    await close.click();
  }
}

test('CW-P33: modules page supports 320px bottom sheet, compatibility check, menu refresh without reload, and removal preview', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [
    MOCK_SCENARIO_KEY,
    'moduller-acik',
  ] as const);
  const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
  const isCompact = viewport.width <= 767 || viewport.height <= 499;

  await page.goto('/administration/modules');
  await expect(page.getByRole('heading', { level: 1, name: 'Modüller', exact: true })).toBeVisible({
    timeout: 30_000,
  });

  // Set a marker on window to verify that enabling/disabling modules never reloads the page.
  await page.evaluate(() => {
    (window as unknown as { __cwP33Marker?: string }).__cwP33Marker = 'alive';
  });

  // Verify 320px+ layout: no horizontal overflow, minimum 14px font size, Outfit first, no native select.
  const metrics = await page.evaluate(() => {
    const root = document.querySelector('.module-page');
    const elements = root
      ? Array.from(root.querySelectorAll('h1, h2, p, label, button, th, td, dt, dd, span')).filter(
          (el) => el.getBoundingClientRect().width > 0 && (el.textContent?.trim() ?? '') !== '',
        )
      : [];
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      fontFamily: root ? getComputedStyle(root).fontFamily : '',
      tooSmall: elements
        .map((el) => ({
          text: el.textContent?.trim().slice(0, 30),
          size: Number.parseFloat(getComputedStyle(el).fontSize),
        }))
        .filter((item) => item.size < 14),
      nativeSelectCount: document.querySelectorAll('select').length,
    };
  });
  expect(metrics.overflow).toBeLessThanOrEqual(0);
  expect(metrics.fontFamily).toMatch(/Outfit/);
  expect(metrics.tooSmall).toEqual([]);
  expect(metrics.nativeSelectCount).toBe(0);

  if (isCompact) {
    // CW-P33-D: On phone viewports (including 320 CSS px), rows are a list and open an 80% bottom sheet.
    const list = page.getByRole('list', { name: 'Kurulu modüller' });
    await expect(list).toBeVisible();

    // B-01: Keyboard focus on row button has no outline ring and flat 0px bottom corners.
    const firstRowBtn = list.getByRole('button', { name: /legacy_notes/ });
    await page.keyboard.press('Tab');
    await firstRowBtn.focus();
    const focusShape = await firstRowBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        outlineStyle: cs.outlineStyle,
        bottomLeft: cs.borderBottomLeftRadius,
        bottomRight: cs.borderBottomRightRadius,
      };
    });
    expect(focusShape).toEqual({
      outlineStyle: 'none',
      bottomLeft: '0px',
      bottomRight: '0px',
    });

    // B-02: Hovering an enabled row keeps `.app-modules-status[data-enabled="true"]` contrast >= 4.5:1 in light & dark themes.
    const measureHoverContrast = async () => {
      const notesBtn = list.getByRole('button', { name: /^notes\b/ });
      await notesBtn.hover();
      return notesBtn.locator('.app-modules-status[data-enabled="true"]').evaluate((badge) => {
        const parse = (raw: string): [number, number, number, number] => {
          const m = raw.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
          if (!m) return [0, 0, 0, 0];
          return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
        };
        const blend = (
          fg: [number, number, number, number],
          bg: [number, number, number, number],
        ): [number, number, number, number] => {
          const a = fg[3] + bg[3] * (1 - fg[3]);
          if (a === 0) return [0, 0, 0, 0];
          return [
            (fg[0] * fg[3] + bg[0] * bg[3] * (1 - fg[3])) / a,
            (fg[1] * fg[3] + bg[1] * bg[3] * (1 - fg[3])) / a,
            (fg[2] * fg[3] + bg[2] * bg[3] * (1 - fg[3])) / a,
            a,
          ];
        };
        const lum = (rgb: [number, number, number, number]) => {
          const chan = [rgb[0], rgb[1], rgb[2]].map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * (chan[0] ?? 0) + 0.7152 * (chan[1] ?? 0) + 0.0722 * (chan[2] ?? 0);
        };
        const ancestors: [number, number, number, number][] = [];
        let cur: HTMLElement | null = badge.parentElement;
        while (cur) {
          ancestors.push(parse(getComputedStyle(cur).backgroundColor));
          cur = cur.parentElement;
        }
        let bg: [number, number, number, number] = [255, 255, 255, 1];
        for (const layer of ancestors.reverse()) {
          bg = blend(layer, bg);
        }
        const cs = getComputedStyle(badge);
        bg = blend(parse(cs.backgroundColor), bg);
        const firstStop = cs.backgroundImage.match(/rgba?\([^)]+\)/)?.[0];
        if (firstStop) {
          bg = blend(parse(firstStop), bg);
        }
        const fg = blend(parse(cs.color), bg);
        const l1 = lum(fg);
        const l2 = lum(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      });
    };
    expect(await measureHoverContrast()).toBeGreaterThanOrEqual(4.5);
    await page.getByRole('button', { name: 'Koyu tema' }).click();
    expect(await measureHoverContrast()).toBeGreaterThanOrEqual(4.5);
    await page.getByRole('button', { name: 'Koyu tema' }).click();

    // CW-P33-A in compact sheet: tap `legacy_notes` and verify Enable is disabled with reason below.
    await list.getByRole('button', { name: /legacy_notes/ }).click();
    const legacySheet = page.getByRole('dialog', { name: 'legacy_notes', exact: true });
    await expect(legacySheet).toBeVisible();
    // B-02: Background application root is marked inert while BottomSheet is open.
    expect(await page.evaluate(() => document.getElementById('root')?.inert)).toBe(true);
    const box = await legacySheet.boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(((box?.height ?? 0) / viewport.height) * 100)).toBe(80);
    // Short non-overflowing sheet body does not add an unnamed tabindex=0 stop; overflowing sheet names its region.
    const legacyOverflows = await legacySheet
      .locator('.atonota-sheet-body')
      .evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    if (legacyOverflows) {
      await expect(legacySheet.locator('.atonota-sheet-body')).toHaveAttribute('role', 'region');
    } else {
      await expect(legacySheet.locator('.atonota-sheet-body')).not.toHaveAttribute('tabindex', '0');
    }

    const legacyEnable = legacySheet.getByRole('button', { name: 'Etkinleştir' });
    await expect(legacyEnable).toBeDisabled();
    await expect(legacySheet).toContainText('>=15.0.0,<16.0.0');

    await page.keyboard.press('Escape');
    await expect(legacySheet).toHaveCount(0);
    expect(await page.evaluate(() => document.getElementById('root')?.inert)).toBe(false);

    // B-03 in compact sheet: running setup for `notes` closes BottomSheet so `Tur: notes` is unobstructed on top.
    await list.getByRole('button', { name: /^notes\b/ }).click();
    const setupSheet = page.getByRole('dialog', { name: 'notes', exact: true });
    await expect(setupSheet).toBeVisible();
    await setupSheet.getByRole('button', { name: 'Kurulumu çalıştır' }).click();
    await expect(setupSheet).toHaveCount(0);
    const tourDialog = page.getByRole('dialog', { name: 'Tur: notes', exact: true });
    await expect(tourDialog).toBeVisible();
    const finishBtn = tourDialog.getByRole('button', { name: 'Bitir' });
    const hitInTour = await finishBtn.evaluate((btn) => {
      const r = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit?.closest('.tour-panel') !== null;
    });
    expect(hitInTour).toBe(true);
    await finishBtn.click();
    await expect(tourDialog).toHaveCount(0);

    // CW-P33-C & CW-P33-B in compact sheet: tap `notes`, check removal preview, then disable & re-enable.
    await list.getByRole('button', { name: /^notes\b/ }).click();
    const notesSheet = page.getByRole('dialog', { name: 'notes', exact: true });
    await expect(notesSheet).toBeVisible();

    await notesSheet.getByRole('button', { name: 'Kaldır' }).click();
    const preview = notesSheet.getByRole('region', { name: /notes kaldırma önizlemesi/i });
    await expect(preview).toContainText('Notlar');
    await expect(preview).toContainText('7 kayıt');
    if (viewport.height < 568) {
      await expect(notesSheet.locator('.atonota-sheet-body')).toHaveAttribute('role', 'region');
      await expect(notesSheet.locator('.atonota-sheet-body')).toHaveAttribute('tabindex', '0');
    }
    await expect(preview.getByRole('button', { name: 'Kaldırmayı onayla' })).toBeDisabled();
    await preview.getByRole('button', { name: 'Vazgeç' }).click();

    await notesSheet.getByRole('button', { name: 'Modülü kapat', exact: true }).click();
    await notesSheet
      .getByRole('region', { name: /notes modülünü kapatın/i })
      .getByRole('button', { name: 'Onayla ve kapat' })
      .click();
    await expect(notesSheet.getByText(/notes kapatıldı/i)).toBeVisible();
    expect(await notesSheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(notesSheet).toHaveCount(0);
  } else {
    // Wide table flow: CW-P33-A, CW-P33-C, CW-P33-B.
    const table = page.getByRole('table');
    await expect(table).toBeVisible();

    // B-06: Table column min-width tokens win specificity (`210px` title, `84px` status).
    const colWidths = await table.evaluate((tbl) => {
      const headers = Array.from(tbl.querySelectorAll('thead th'));
      return {
        moduleMin: headers[0] ? getComputedStyle(headers[0]).minWidth : '',
        statusMin: headers[1] ? getComputedStyle(headers[1]).minWidth : '',
      };
    });
    expect(colWidths).toEqual({ moduleMin: '210px', statusMin: '84px' });

    const legacyRow = table.locator('tr', { hasText: 'legacy_notes' });
    const legacyEnable = legacyRow.getByRole('button', { name: 'Etkinleştir' });
    await expect(legacyEnable).toBeDisabled();
    await expect(legacyRow).toContainText('>=15.0.0,<16.0.0');

    const notesRow = table.locator('tr', { hasText: /^notes/ }).first();
    // B-04: Focusing a module action on wide and narrowing to 320px keeps focus on that module's compact row button.
    await notesRow.getByRole('button', { name: 'Modülü kapat', exact: true }).focus();
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(
      page.getByRole('list', { name: 'Kurulu modüller' }).getByRole('button', { name: /^notes\b/ }),
    ).toBeFocused();
    await page.setViewportSize(viewport);
    await expect(table).toBeVisible();

    await notesRow.getByRole('button', { name: 'Kaldır' }).click();
    const preview = page.getByRole('region', { name: /notes kaldırma önizlemesi/i });
    await expect(preview).toContainText('Notlar');
    await expect(preview).toContainText('7 kayıt');
    await expect(preview.getByRole('button', { name: 'Kaldırmayı onayla' })).toBeDisabled();

    // B-04: Resizing wide -> compact -> wide keeps the active removal preview, checked box, and focus intact,
    // and cancelling a wide-opened review after narrowing to compact restores focus to the compact row button.
    await preview.getByRole('checkbox', { name: 'Önizlemeyi okudum.' }).check();
    await page.setViewportSize({ width: 320, height: 568 });
    const resizedSheet = page.getByRole('dialog', { name: 'notes', exact: true });
    await expect(resizedSheet).toBeVisible();
    await expect(resizedSheet.getByRole('checkbox', { name: 'Önizlemeyi okudum.' })).toBeChecked();
    await resizedSheet.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(resizedSheet).toHaveCount(0);
    await expect(
      page.getByRole('list', { name: 'Kurulu modüller' }).getByRole('button', { name: /^notes\b/ }),
    ).toBeFocused();
    await page.setViewportSize(viewport);
    await expect(table).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');

    await notesRow.getByRole('button', { name: 'Modülü kapat', exact: true }).click();
    await page
      .getByRole('region', { name: /notes modülünü kapatın/i })
      .getByRole('button', { name: 'Onayla ve kapat' })
      .click();
  }

  // Verify `Notlar` left the menu and the page did not reload.
  await openMenuIfCompact(page);
  const drawer = page.locator('#shell-drawer');
  await expect(drawer.getByRole('link', { name: 'Notlar', exact: true })).toHaveCount(0);
  await closeMenuIfCompact(page);
  expect(
    await page.evaluate(() => (window as unknown as { __cwP33Marker?: string }).__cwP33Marker),
  ).toBe('alive');

  // Re-enable `notes` and verify `Notlar` returns to the menu without page reload.
  if (isCompact) {
    await page
      .getByRole('list', { name: 'Kurulu modüller' })
      .getByRole('button', { name: /^notes\b/ })
      .click();
    const notesSheet = page.getByRole('dialog', { name: 'notes', exact: true });
    await notesSheet.getByRole('button', { name: 'Etkinleştir' }).click();
    await notesSheet
      .getByRole('region', { name: /notes modülünü etkinleştirin/i })
      .getByRole('button', { name: 'Onayla ve etkinleştir' })
      .click();
    await page.keyboard.press('Escape');
    await expect(notesSheet).toHaveCount(0);
  } else {
    const notesRow = page
      .getByRole('table')
      .locator('tr', { hasText: /^notes/ })
      .first();
    await notesRow.getByRole('button', { name: 'Etkinleştir' }).click();
    await page
      .getByRole('region', { name: /notes modülünü etkinleştirin/i })
      .getByRole('button', { name: 'Onayla ve etkinleştir' })
      .click();
  }

  await openMenuIfCompact(page);
  await expect(drawer.getByRole('link', { name: 'Notlar', exact: true })).toBeVisible();
  await closeMenuIfCompact(page);
  expect(
    await page.evaluate(() => (window as unknown as { __cwP33Marker?: string }).__cwP33Marker),
  ).toBe('alive');

  expect((await new AxeBuilder({ page }).include('.module-page').analyze()).violations).toEqual([]);

  // B-01: On compact viewports with motion active, closing mid-flight updates focus/ARIA at once and reverses smoothly.
  if (isCompact) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const notesRowBtn = page
      .getByRole('list', { name: 'Kurulu modüller' })
      .getByRole('button', { name: /^notes\b/ });
    await notesRowBtn.click();
    await expect(page.locator('.atonota-sheet-layer[data-open]')).toHaveCount(1);
    await page.waitForTimeout(40);
    const midFlight = await page.evaluate(async () => {
      const sheet = document.querySelector<HTMLElement>('.atonota-sheet');
      // The opening keeps lifting the sheet between two reads on a slow machine. Hold it, so that only
      // a jump caused by closing can change the position.
      const opening = sheet?.getAnimations() ?? [];
      for (const motion of opening) motion.pause();
      await Promise.all(opening.map((motion) => motion.ready));
      const topBefore = sheet?.getBoundingClientRect().top ?? 0;
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
      await Promise.resolve();
      const layer = document.querySelector<HTMLElement>('.atonota-sheet-layer');
      const topImmediate = sheet ? sheet.getBoundingClientRect().top : topBefore;
      return {
        activeTag: document.activeElement?.tagName ?? '',
        activeText: document.activeElement?.textContent ?? '',
        layerMounted: layer !== null,
        layerHidden: layer?.getAttribute('aria-hidden') ?? null,
        layerInert: layer?.hasAttribute('inert') ?? false,
        rootInert: document.getElementById('root')?.inert ?? true,
        jumpedUp: topImmediate < topBefore - 2,
      };
    });
    expect(midFlight.activeTag).toBe('BUTTON');
    expect(midFlight.activeText).toContain('notes');
    if (midFlight.layerMounted) {
      expect(midFlight.layerHidden).toBe('true');
      expect(midFlight.layerInert).toBe(true);
    }
    expect(midFlight.rootInert).toBe(false);
    expect(midFlight.jumpedUp).toBe(false);
    await expect(page.locator('.atonota-sheet-layer')).toHaveCount(0);
  }
});
