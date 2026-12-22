/**
 * Brand values the panel reads at start-up (AJA-4625, decision 0024 sections 3.2 and 4).
 *
 * The bundle carries no brand. `ready.ts` loads it with a top-level await; every module that reads the
 * brand when it runs imports `@/brand/ready`, so it waits for the answer. The server
 * serves `<base>brand/brand.json` from the brand folder (`vite/brand-plugin.ts`, `scripts/brand.mjs`).
 * Texts hold a `{brand}` gap; `brandText` fills it. Example: "{brand} ile oturum aç".
 */

export interface BrandTokens {
  schema: 'brand-tokens/v1';
  color: {
    primary: string;
    primaryHover: string;
    primaryActive: string;
    /** Accent text, links and the focus indicator. */
    accent: { light: string; dark: string };
  };
  font: { family: string };
}

export interface Brand {
  schema: 'brand/v1';
  /** Visible app name: page title, top bar, assistant. Source: `APP_NAME`. */
  appName: string;
  /** Visible identity product name: sign-in button and product page. Source: `PRODUCT_NAME`. */
  productName: string;
  tokens: BrandTokens;
  /** Image files under `<base>brand/`. Missing keys mean the file does not exist. */
  files: { logo?: string; logoDark?: string; favicon?: string };
}

export const BRAND_PATH = 'brand/';
export const BRAND_DOCUMENT = 'brand.json';
/** The `{brand}` gap in texts. */
export const BRAND_GAP = '{brand}';

const HEX = /^#[0-9a-f]{6}$/;
const FONT = /^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/;
const FILE_NAMES: Record<keyof Brand['files'], string> = {
  logo: 'logo.svg',
  logoDark: 'logo-dark.svg',
  favicon: 'favicon.svg',
};

/**
 * The brand lives on `globalThis`, so every copy of this module sees the same value
 * (tests that reset modules, the Vite SSR loader in scripts/shared-tokens.mjs).
 */
const STORE = Symbol.for('panel.brand');
interface BrandStore {
  [STORE]?: Brand;
}

function fail(field: string): never {
  throw new Error(`brand.json: invalid ${field}`);
}

function name(value: unknown, field: string): string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= 80
    ? value
    : fail(field);
}

function color(value: unknown, field: string): string {
  return typeof value === 'string' && HEX.test(value) ? value : fail(`color ${field}`);
}

/** Checks the shape of brand.json. The server has already checked contrast and SVG safety. */
export function parseBrand(data: unknown): Brand {
  const d = (data ?? {}) as Partial<Brand>;
  if (d.schema !== 'brand/v1') fail('schema');
  const t = (d.tokens ?? {}) as Partial<BrandTokens>;
  const c = (t.color ?? {}) as Partial<BrandTokens['color']>;
  const files = (d.files ?? {}) as Record<string, unknown>;
  const checkedFiles: Brand['files'] = {};
  for (const [key, value] of Object.entries(files)) {
    const expected = FILE_NAMES[key as keyof Brand['files']];
    if (expected === undefined || value !== expected) fail('files');
    checkedFiles[key as keyof Brand['files']] = expected;
  }
  const family = t.font?.family;
  if (typeof family !== 'string' || !FONT.test(family)) fail('font');
  return {
    schema: 'brand/v1',
    appName: name(d.appName, 'appName'),
    productName: name(d.productName, 'productName'),
    tokens: {
      schema: 'brand-tokens/v1',
      color: {
        primary: color(c.primary, 'primary'),
        primaryHover: color(c.primaryHover, 'primaryHover'),
        primaryActive: color(c.primaryActive, 'primaryActive'),
        accent: {
          light: color(c.accent?.light, 'accent.light'),
          dark: color(c.accent?.dark, 'accent.dark'),
        },
      },
      font: { family },
    },
    files: checkedFiles,
  };
}

export function setBrand(brand: Brand): void {
  (globalThis as BrandStore)[STORE] = brand;
}

export function hasBrand(): boolean {
  return (globalThis as BrandStore)[STORE] !== undefined;
}

/** The loaded brand. Throws if `loadBrand` (or `setBrand` in tests) has not run yet. */
export function getBrand(): Brand {
  const current = (globalThis as BrandStore)[STORE];
  if (!current) throw new Error('Brand is not loaded. Import @/brand/ready before reading it.');
  return current;
}

/** Fills every `{brand}` gap. */
export function brandText(template: string, value: string): string {
  return template.split(BRAND_GAP).join(value);
}

export function brandAssetUrl(baseUrl: string, file: string): string {
  return `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}${BRAND_PATH}${file}`;
}

interface LoadBrandOptions {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  baseUrl: string;
  document: Document;
}

/** Reads brand.json, stores it, and sets the page title and tab icon. */
export async function loadBrand({ fetch, baseUrl, document }: LoadBrandOptions): Promise<Brand> {
  const url = brandAssetUrl(baseUrl, BRAND_DOCUMENT);
  // The server sends `Cache-Control: no-cache`; index.html preloads the same URL.
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`${BRAND_DOCUMENT} could not be read (${response.status})`);
  const brand = parseBrand(await response.json());
  setBrand(brand);
  document.title = brand.appName;
  if (brand.files.favicon) {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    link.href = brandAssetUrl(baseUrl, brand.files.favicon);
    document.head.append(link);
  }
  return brand;
}
