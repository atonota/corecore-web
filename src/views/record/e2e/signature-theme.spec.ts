import { expect, test, type Page } from '../../../../tests/setup/playwright-fixtures';

/** A signature is ink on paper: dark on a light surface in both themes. The saved image is transparent. */
const open = async (page: Page, colorScheme: 'light' | 'dark') => {
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
  await page.goto('/src/views/record/harness/?theme=system');
  await expect(page.locator('.rv-root')).toHaveAttribute('data-theme', colorScheme);
  await page.locator('canvas.rv-signature-canvas').scrollIntoViewIfNeeded();
};
const field = (page: Page) => page.locator('[data-fieldname="signature"]');
const preview = (page: Page) => field(page).locator('img');

type Line = readonly [from: number, to: number];
/** Draws a flat line in the middle of the pad. The positions are parts of the pad's width. */
async function draw(page: Page, [from, to]: Line, release = true) {
  const box = await field(page).locator('canvas').boundingBox();
  if (!box) throw new Error('No signature pad');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, y, { steps: 6 });
  if (release) await page.mouse.up();
}

/** Reads the pixels of an image or the pad: the strongest ink, its amount, and the paper around it. */
const ink = (page: Page, selector: string, source?: string) =>
  page.evaluate(
    async ([target, url]) => {
      const el = document.querySelector<HTMLImageElement | HTMLCanvasElement>(target);
      if (!el) throw new Error(`Missing: ${target}`);
      const image = new Image();
      image.src = url ?? (el instanceof HTMLCanvasElement ? el.toDataURL() : el.src);
      await image.decode();
      const copy = document.createElement('canvas');
      copy.width = image.naturalWidth;
      copy.height = image.naturalHeight;
      const context = copy.getContext('2d');
      if (!context) throw new Error('No canvas');
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      let best = 0;
      let amount = 0;
      for (let i = 0; i < data.length; i += 4) {
        if ((data[i + 3] ?? 0) > 0) amount += 1;
        if ((data[i + 3] ?? 0) > (data[best + 3] ?? 0)) best = i;
      }
      const [r = 0, g = 0, b = 0, alpha = 0] = data.slice(best, best + 4);
      let node: Element | null = el;
      let paper = [255, 255, 255];
      for (; node; node = node.parentElement) {
        const [pr = 0, pg = 0, pb = 0, pa = 1] = (
          getComputedStyle(node).backgroundColor.match(/[\d.]+/g) ?? []
        ).map(Number);
        if (pa === 1) {
          paper = [pr, pg, pb];
          break;
        }
      }
      const light = (color: number[]) => {
        const [lr = 0, lg = 0, lb = 0] = color.map((value) => {
          const x = value / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
      };
      const seen = [r, g, b].map((v, i) => (v * alpha + (paper[i] ?? 0) * (255 - alpha)) / 255);
      const [a, z] = [light(seen), light(paper)];
      return {
        amount,
        /** The brightest channel of the ink. */
        brightest: Math.max(r, g, b),
        cornerAlpha: data[3],
        contrast: (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05),
        paper,
      };
    },
    [selector, source] as const,
  );
const PAD = 'canvas.rv-signature-canvas';
const PREVIEW = '[data-fieldname="signature"] img';

for (const theme of ['light', 'dark'] as const) {
  test(`a signature drawn in the ${theme} theme is dark ink on light paper`, async ({ page }) => {
    await open(page, theme);
    await draw(page, [0.2, 0.7]);
    const pad = await ink(page, PAD);
    expect(pad.brightest).toBeLessThanOrEqual(40);
    expect(pad.contrast).toBeGreaterThanOrEqual(3);
    expect(pad.paper).toEqual([255, 255, 255]);

    await page.getByRole('button', { name: /^Kaydet/ }).click();
    const main = page.locator('main');
    await expect(main).toHaveAttribute('data-saved', /signature/);
    const { signature } = JSON.parse((await main.getAttribute('data-saved')) ?? '{}') as {
      signature: string;
    };
    expect(signature).toMatch(/^data:image\/png/);
    const saved = await ink(page, PAD, signature);
    expect(saved.amount).toBeGreaterThan(0);
    expect(saved.brightest).toBeLessThanOrEqual(40);
    expect(saved.cornerAlpha).toBe(0);
  });

  test(`a signature typed in the ${theme} theme is dark ink on light paper`, async ({ page }) => {
    await open(page, theme);
    await field(page).getByText('Yaz', { exact: false }).first().click();
    await field(page).getByRole('textbox').fill('Örnek Kişi');
    await field(page).getByRole('button').first().click();
    await expect(preview(page)).toBeVisible();
    const typed = await ink(page, PREVIEW);
    expect(typed.amount).toBeGreaterThan(0);
    expect(typed.brightest).toBeLessThanOrEqual(40);
    expect(typed.cornerAlpha).toBe(0);
    expect(typed.contrast).toBeGreaterThanOrEqual(3);

    // An image that already exists stays visible in the other theme too.
    const other = theme === 'light' ? 'dark' : 'light';
    await page.emulateMedia({ colorScheme: other });
    await expect(page.locator('.rv-root')).toHaveAttribute('data-theme', other);
    expect((await ink(page, PREVIEW)).contrast).toBeGreaterThanOrEqual(3);
  });
}

test('the drawing stays visible when the theme changes under the pen', async ({ page }) => {
  await open(page, 'light');
  await draw(page, [0.1, 0.4]);
  await draw(page, [0.5, 0.7], false);
  const before = await ink(page, PAD);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('.rv-root')).toHaveAttribute('data-theme', 'dark');
  const during = await ink(page, PAD);
  expect(during.amount).toBe(before.amount);
  expect(during.contrast).toBeGreaterThanOrEqual(3);
  const box = await field(page).locator('canvas').boundingBox();
  if (!box) throw new Error('No signature pad');
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  const after = await ink(page, PAD);
  expect(after.amount).toBeGreaterThan(before.amount);
  expect(after.brightest).toBeLessThanOrEqual(40);
  expect(after.contrast).toBeGreaterThanOrEqual(3);
});
