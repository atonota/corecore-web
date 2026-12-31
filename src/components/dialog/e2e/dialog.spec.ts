import { expect, test, type Locator, type Page } from '../../../../tests/setup/playwright-fixtures';
import {
  applyPseudoLocale,
  expectNoProblems,
  findClippedButtons,
  findSmallTargets,
  openInNarrowContainer,
  scaleRootText,
  settle,
  type PseudoMode,
} from '../../../testing/gilt/playwright';
import { foldLabel } from '../labels';

// Shared demo route (AGENTS.md, src/shell/routes.ts). Opens only in the e2e build.
const DEMO = '/_demo/dialog';

/** Confirm labels that do not say the result. A confirm button with only these words fails. */
const VAGUE = ['tamam', 'ok', 'okay', 'evet', 'yes', 'iptal', 'cancel', 'onayla', 'confirm'];

const MODES: PseudoMode[] = ['long', 'rtl', 'german'];

/**
 * CSS selectors for the size tests only. Behaviour tests find elements by role and name.
 * Most parts carry the own class names the shared components put on antd slots.
 * `.ant-popconfirm-buttons` is an antd internal: Popconfirm has no slot for its button row.
 * The reason and the removal condition are in the header of `dialog.css`.
 */
const PART = {
  modal: '.atonota-modal',
  modalFooter: '.atonota-dialog-footer',
  modalWrap: '.atonota-dialog-wrap',
  modalBody: '.atonota-dialog-body',
  popconfirm: '.atonota-popconfirm',
  popconfirmBox: '.atonota-popconfirm-box',
  popconfirmButtons: '.atonota-popconfirm .ant-popconfirm-buttons',
  panel: '.atonota-side-panel',
  panelBox: '.atonota-side-panel .atonota-dialog-box',
} as const;

async function openDemo(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(DEMO);
  // The e2e build starts the mock server first. Under a full parallel run this can take a while.
  await expect(page.getByTestId('drafts')).toBeVisible({ timeout: 20_000 });
  await settle(page);
}

/**
 * Waits two animation frames in the page. A focus step planned for the next frame has run
 * then, so a focus check after it cannot pass too early.
 */
async function afterFrames(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** Boxes of the visible buttons in order. */
async function buttonBoxes(page: Page, scope: string) {
  return page.locator(`${scope} button:visible`).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    }),
  );
}

function expectStacked(boxes: { top: number; bottom: number }[], label: string) {
  expect(boxes.length, `${label}: two buttons`).toBeGreaterThanOrEqual(2);
  boxes.slice(1).forEach((box, i) => {
    const above = boxes[i]?.bottom ?? 0;
    expect(box.top, `${label}: button ${i + 2} is below button ${i + 1}`).toBeGreaterThanOrEqual(
      above - 1,
    );
  });
}

test.describe('Dialogs in a narrow area', () => {
  for (const mode of MODES) {
    test(`modal buttons stack and are not clipped at 260 px, 200 % text, ${mode}`, async ({
      page,
    }, testInfo) => {
      await openDemo(page);
      await page.getByTestId('remove-Mart taslağı').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await scaleRootText(page);
      await applyPseudoLocale(page, mode);
      await openInNarrowContainer(page, PART.modal);
      await settle(page);
      expectStacked(await buttonBoxes(page, PART.modalFooter), 'modal');
      await expectNoProblems(
        page,
        testInfo,
        'clipping',
        await findClippedButtons(page, { scope: PART.modal }),
      );
      await expectNoProblems(
        page,
        testInfo,
        'touch',
        await findSmallTargets(page, { scope: PART.modalFooter }),
      );
      await testInfo.attach(`modal-${mode}`, {
        body: await page.locator(PART.modal).screenshot(),
        contentType: 'image/png',
      });
    });
  }

  test('popconfirm buttons stack and are not clipped at 260 px with long text', async ({
    page,
  }, testInfo) => {
    await openDemo(page);
    await page.getByTestId('open-popconfirm').click();
    await expect(page.getByRole('button', { name: 'Vazgeç' })).toBeVisible();
    await applyPseudoLocale(page, 'long');
    await openInNarrowContainer(page, PART.popconfirmBox);
    await settle(page);
    expectStacked(await buttonBoxes(page, PART.popconfirmButtons), 'popconfirm');
    await expectNoProblems(
      page,
      testInfo,
      'clipping',
      await findClippedButtons(page, { scope: PART.popconfirm }),
    );
    await expectNoProblems(
      page,
      testInfo,
      'touch',
      await findSmallTargets(page, { scope: PART.popconfirmButtons }),
    );
  });

  test('side panel close button is not clipped at 260 px with long text', async ({
    page,
  }, testInfo) => {
    await openDemo(page);
    await page.getByTestId('open-panel').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await scaleRootText(page);
    await applyPseudoLocale(page, 'long');
    await openInNarrowContainer(page, PART.panelBox);
    await expectNoProblems(
      page,
      testInfo,
      'clipping',
      await findClippedButtons(page, { scope: PART.panel }),
    );
  });
});

test.describe('Confirm buttons say the result', () => {
  async function expectResultLabel(button: Locator) {
    await expect(button).toBeVisible();
    const visible = (await button.innerText()).trim();
    const name = (await button.getAttribute('aria-label')) ?? visible;
    for (const text of [visible, name]) {
      expect(VAGUE, `"${text}" does not say the result`).not.toContain(foldLabel(text));
    }
    // The accessible name is the visible text, so voice control finds the button.
    expect(name).toBe(visible);
  }

  test('modal and popconfirm confirm buttons name their result', async ({ page }) => {
    await openDemo(page);
    await page.getByTestId('remove-Mart taslağı').click();
    const dialog = page.getByRole('dialog');
    await expectResultLabel(dialog.getByRole('button', { name: 'Taslağı sil' }));
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByTestId('open-long').click();
    await expectResultLabel(dialog.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByTestId('open-popconfirm').click();
    await expectResultLabel(
      page.getByRole('button', { name: 'Bağlantıyı kaldır', exact: true }).last(),
    );
  });
});

test.describe('Focus returns to a meaningful place', () => {
  test('closing a modal returns focus to the button that opened it', async ({ page }) => {
    await openDemo(page);
    const opener = page.getByTestId('open-long');
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('closing a side panel and a popconfirm returns focus to the opener', async ({ page }) => {
    await openDemo(page);
    const panel = page.getByTestId('open-panel');
    await panel.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(panel).toBeFocused();

    const pop = page.getByTestId('open-popconfirm');
    await pop.focus();
    await page.keyboard.press('Enter');
    const cancel = page.getByRole('button', { name: 'Vazgeç' });
    await expect(cancel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(cancel).toBeHidden();
    await expect(pop).toBeFocused();
  });

  test('a click outside the popconfirm keeps focus on the clicked field', async ({ page }) => {
    await openDemo(page);
    await page.getByTestId('open-popconfirm').click();
    const cancel = page.getByRole('button', { name: 'Vazgeç' });
    await expect(cancel).toBeVisible();
    const note = page.getByRole('textbox', { name: 'Not' });
    await note.click();
    await expect(cancel).toBeHidden();
    await afterFrames(page);
    await expect(note).toBeFocused();
  });

  test('focus moved out of the side panel on purpose stays there after closing', async ({
    page,
  }) => {
    await openDemo(page);
    // The close motion runs here. Drawer calls afterOpenChange(false) when it ends, after the
    // focus already moved to the note.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.getByTestId('open-panel').click();
    const panel = page.getByRole('dialog');
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Nota geç' }).click();
    await expect(panel).toBeHidden();
    await afterFrames(page);
    await expect(page.getByRole('textbox', { name: 'Not' })).toBeFocused();
  });

  test('when the opener is deleted, focus moves to the neighbouring record', async ({ page }) => {
    await openDemo(page);
    const dialog = page.getByRole('dialog');
    await page.getByTestId('remove-Nisan taslağı').click();
    await dialog.getByRole('button', { name: 'Taslağı sil' }).click();
    await expect(page.getByTestId('remove-Nisan taslağı')).toHaveCount(0);
    await expect(page.getByTestId('remove-Mayıs taslağı')).toBeFocused();

    // The last record has no next neighbour, so focus moves to the previous one.
    await page.getByTestId('remove-Mayıs taslağı').click();
    await dialog.getByRole('button', { name: 'Taslağı sil' }).click();
    await expect(page.getByTestId('remove-Mayıs taslağı')).toHaveCount(0);
    await expect(page.getByTestId('remove-Mart taslağı')).toBeFocused();
  });
});

test.describe('Short height with the phone keyboard open', () => {
  test.use({ viewport: { width: 320, height: 300 } });

  test('the last button stays visible and the body scrolls on its own', async ({
    page,
  }, testInfo) => {
    await openDemo(page);
    await page.getByTestId('open-long').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const footer = page.locator(PART.modalFooter);
    await applyPseudoLocale(page, 'long');
    await settle(page);
    // A collapsed body can still report scrollable overflow. At least one line must be readable.
    const bodyLines = await page
      .locator(PART.modalBody)
      .evaluate((body) => body.clientHeight / Number.parseFloat(getComputedStyle(body).lineHeight));
    expect(bodyLines, 'the body has room for a line of text').toBeGreaterThanOrEqual(1);
    const last = footer.locator('button').last();
    const box = (await last.boundingBox()) ?? { y: -1, height: 0 };
    expect(box.y, 'last button top is on screen').toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, 'last button bottom is on screen').toBeLessThanOrEqual(300);
    // The page and the modal wrapper do not scroll. Only the body scrolls.
    const wrapScroll = await page
      .locator(PART.modalWrap)
      .evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(wrapScroll, 'modal wrapper does not scroll').toBeLessThanOrEqual(1);
    const bodyScrolls = await page.locator(PART.modalBody).evaluate((body) =>
      [body, ...Array.from(body.querySelectorAll<HTMLElement>('*'))].some((el) => {
        const style = getComputedStyle(el);
        return /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
      }),
    );
    expect(bodyScrolls, 'modal body scrolls on its own').toBe(true);
    await testInfo.attach('modal-320x300', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  });

  test('the demo page fits the width at 200 % text', async ({ page }) => {
    await openDemo(page);
    await scaleRootText(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
