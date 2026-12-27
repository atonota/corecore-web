import { inflateSync } from 'node:zlib';

import { expect, test, type Locator, type Page } from '../../../../tests/setup/playwright-fixtures';
import { isRingShadow, splitShadows } from '../../../../tests/setup/odak-gostergesi';

const BIDI_DEMO_RTL = '/_demo/bidi?pseudo=ar-XB';
const BIDI_DEMO_LTR = '/_demo/bidi?pseudo=off';
const HOME_RTL = '/?pseudo=ar-XB';
const AI_STUDIO_RTL = '/panel/ai?pseudo=ar-XB';

interface DecodedPng {
  width: number;
  height: number;
  bpp: 3 | 4;
  data: Uint8Array;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Decodes an 8-bit RGB/RGBA PNG buffer from Playwright screenshot() into raw pixel channels. */
function decodePng(buffer: Buffer): DecodedPng {
  let offset = 8;
  let width = 0;
  let height = 0;
  let bpp: 3 | 4 = 4;
  const idatParts: Buffer[] = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      const bitDepth = chunk[8];
      const colorType = chunk[9];
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
        throw new Error(`Unsupported PNG format: bitDepth=${bitDepth} colorType=${colorType}`);
      }
      bpp = colorType === 6 ? 4 : 3;
    } else if (type === 'IDAT') {
      idatParts.push(chunk);
    } else if (type === 'IEND') {
      break;
    }
  }

  const raw = inflateSync(Buffer.concat(idatParts));
  const stride = width * bpp;
  const data = new Uint8Array(height * stride);

  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    const prevStart = (y - 1) * stride;

    for (let i = 0; i < stride; i += 1) {
      const byte = raw[rowStart + i] ?? 0;
      const left = i >= bpp ? (data[outStart + i - bpp] ?? 0) : 0;
      const up = y > 0 ? (data[prevStart + i] ?? 0) : 0;
      const upLeft = y > 0 && i >= bpp ? (data[prevStart + i - bpp] ?? 0) : 0;

      let recon = byte;
      if (filter === 1) recon = (byte + left) & 0xff;
      else if (filter === 2) recon = (byte + up) & 0xff;
      else if (filter === 3) recon = (byte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) recon = (byte + paethPredictor(left, up, upLeft)) & 0xff;
      data[outStart + i] = recon;
    }
  }

  return { width, height, bpp, data };
}

/** Measures the weighted horizontal centre of ink pixels within a vertical band [yMinRatio, yMaxRatio]. */
function bandInkCenterX(png: DecodedPng, yMinRatio: number, yMaxRatio: number): number {
  const bgR = png.data[0] ?? 255;
  const bgG = png.data[1] ?? 255;
  const bgB = png.data[2] ?? 255;
  const yStart = Math.max(0, Math.floor(png.height * yMinRatio));
  const yEnd = Math.min(png.height - 1, Math.ceil(png.height * yMaxRatio));

  let weightedX = 0;
  let totalWeight = 0;

  for (let y = yStart; y <= yEnd; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const idx = (y * png.width + x) * png.bpp;
      const dr = Math.abs((png.data[idx] ?? bgR) - bgR);
      const dg = Math.abs((png.data[idx + 1] ?? bgG) - bgG);
      const db = Math.abs((png.data[idx + 2] ?? bgB) - bgB);
      const diff = dr + dg + db;
      if (diff > 30) {
        weightedX += x * diff;
        totalWeight += diff;
      }
    }
  }

  return totalWeight > 0 ? weightedX / totalWeight : png.width / 2;
}

async function chevronDirection(svgLocator: Locator): Promise<'left' | 'right'> {
  await svgLocator.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
  const png = decodePng(await svgLocator.screenshot());
  const midTipX = bandInkCenterX(png, 0.45, 0.55);
  const topArmX = bandInkCenterX(png, 0.2, 0.3);
  const bottomArmX = bandInkCenterX(png, 0.7, 0.8);
  const armMeanX = (topArmX + bottomArmX) / 2;
  return midTipX > armMeanX ? 'right' : 'left';
}

async function checkmarkUpperTailRatio(svgLocator: Locator): Promise<number> {
  await svgLocator.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
  const png = decodePng(await svgLocator.screenshot());
  const upperTailX = bandInkCenterX(png, 0.24, 0.4);
  return upperTailX / png.width;
}

function tabKey(browserName: string) {
  return browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
}

async function overflowX(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test('CW-P12-A: ar-XB mirrors directional icons so back points right while checkmarks and non-directional icons stay unmirrored', async ({
  page,
  browserName,
}) => {
  await page.goto(BIDI_DEMO_RTL);
  await expect(page.locator('.bidi-demo')).toBeVisible({ timeout: 20_000 });

  const html = page.locator('html');
  await expect(html).toHaveAttribute('lang', 'ar-XB');
  await expect(html).toHaveAttribute('dir', 'rtl');

  const tokenValue = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--icon-rtl-scale').trim(),
  );
  expect(tokenValue).toBe('-1 1');

  // Outfit is the primary UI font and body/control text is at least 14 CSS px.
  const typographyCheck = await page.evaluate(() => {
    const bodyStyle = getComputedStyle(document.body);
    const demo = document.querySelector('.bidi-demo');
    const sizes = Array.from(demo?.querySelectorAll<HTMLElement>('h1, h2, p, button, span') ?? [])
      .filter((el) => (el.textContent ?? '').trim().length > 0)
      .map((el) => parseFloat(getComputedStyle(el).fontSize));
    return {
      fontFamily: bodyStyle.fontFamily,
      minFontSize: sizes.length > 0 ? Math.min(...sizes) : 0,
    };
  });
  expect(typographyCheck.fontFamily.toLowerCase()).toContain('outfit');
  expect(typographyCheck.minFontSize).toBeGreaterThanOrEqual(14);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);

  // Mirrored icons: CaretLeft (back), ArrowRight (forward), ChatCircle (chat).
  const backSvg = page.getByTestId('bidi-icon-back').locator('svg');
  const forwardSvg = page.getByTestId('bidi-icon-forward').locator('svg');
  const chatSvg = page.getByTestId('bidi-icon-chat').locator('svg');

  await expect(backSvg).toBeVisible();
  await expect(forwardSvg).toBeVisible();
  await expect(chatSvg).toBeVisible();

  await expect(backSvg).toHaveCSS('scale', '-1 1');
  await expect(forwardSvg).toHaveCSS('scale', '-1 1');
  await expect(chatSvg).toHaveCSS('scale', '-1 1');
  expect(await chevronDirection(backSvg)).toBe('right');

  // Non-mirrored icons: Clock, Play, Check, Question, BrandLogo.
  const clockSvg = page.getByTestId('bidi-icon-clock').locator('svg');
  const playSvg = page.getByTestId('bidi-icon-play').locator('svg');
  const checkSvg = page.getByTestId('bidi-icon-check').locator('svg');
  const questionSvg = page.getByTestId('bidi-icon-question').locator('svg');
  const brandLogo = page.getByTestId('bidi-icon-brand');

  for (const icon of [clockSvg, playSvg, checkSvg, questionSvg, brandLogo]) {
    await expect(icon).toBeVisible();
    await expect(icon).toHaveCSS('scale', 'none');
  }
  // Checkmark upper-right tail stays on the right half in ar-XB.
  expect(await checkmarkUpperTailRatio(checkSvg)).toBeGreaterThan(0.55);

  // Keyboard focus uses no surrounding ring.
  const backBtn = page.getByTestId('bidi-icon-back');
  await backBtn.focus();
  await page.keyboard.press(tabKey(browserName));
  const focusedStyle = await page.evaluate(() => {
    const active = document.activeElement;
    if (!active) return { outline: 'none', shadow: 'none' };
    const s = getComputedStyle(active);
    return { outline: s.outlineStyle, shadow: s.boxShadow };
  });
  expect(focusedStyle.outline).toBe('none');
  expect(splitShadows(focusedStyle.shadow).some(isRingShadow)).toBe(false);

  // Turning off pseudo locale restores LTR where the back arrow points left.
  await page.goto(BIDI_DEMO_LTR);
  await expect(page.locator('.bidi-demo')).toBeVisible({ timeout: 20_000 });
  await expect(html).toHaveAttribute('dir', 'ltr');
  await expect(backSvg).toHaveCSS('scale', 'none');
  expect(await chevronDirection(backSvg)).toBe('left');
});

test('product screens in ar-XB mirror directional icons, keep check/clock/question/logo unmirrored, and align logical layout without overflow', async ({
  page,
}) => {
  await page.goto(HOME_RTL);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.shell-home')).toBeVisible({ timeout: 20_000 });

  // Shell top bar brand logo and help tab question mark never mirror.
  const shellLogo = page.locator('.shell-brand .shell-logo').first();
  const helpQuestionSvg = page.locator('.shell-help-tab svg').first();
  await expect(shellLogo).toHaveCSS('scale', 'none');
  await expect(helpQuestionSvg).toHaveCSS('scale', 'none');

  // Help tab anchors logically to inline-end (left edge in RTL) and its touch target stays inside viewport.
  const tabGeometry = await page.locator('.shell-help-tab').evaluate((el) => {
    const rect = el.getBoundingClientRect();
    const hit = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--hit-target'),
    );
    const probeX = Math.min(window.innerWidth - 2, rect.left + hit - 2);
    const probeY = rect.top + rect.height / 2;
    const hitEl = document.elementFromPoint(probeX, probeY);
    return {
      left: Math.round(rect.left),
      onTab: !!hitEl?.closest('.shell-help-tab'),
    };
  });
  expect(tabGeometry.left).toBeLessThanOrEqual(1);
  expect(tabGeometry.onTab).toBe(true);

  // Home page approve checkmark and recent-changes clock never mirror.
  const approveSvg = page.locator('.shell-home-act .ant-btn-primary svg').first();
  const clockSvg = page.locator('.shell-home-recent svg').first();
  await expect(approveSvg).toBeVisible();
  await expect(approveSvg).toHaveCSS('scale', 'none');
  expect(await checkmarkUpperTailRatio(approveSvg)).toBeGreaterThan(0.55);
  await expect(clockSvg).toBeVisible();
  await expect(clockSvg).toHaveCSS('scale', 'none');
  expect(await overflowX(page)).toBeLessThanOrEqual(0);

  // AI Studio screen: on narrow viewports (< 1140 px) ChatCircle and SidebarSimple buttons mirror in RTL.
  await page.goto(AI_STUDIO_RTL);
  await expect(page.locator('.ai-studio')).toBeVisible({ timeout: 20_000 });
  const viewportWidth = page.viewportSize()?.width ?? 320;
  if (viewportWidth < 1140) {
    const headerIcons = page.locator('.ai-head button svg');
    await expect(headerIcons.first()).toHaveCSS('scale', '-1 1');
    await expect(headerIcons.nth(1)).toHaveCSS('scale', '-1 1');
  }
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
});
