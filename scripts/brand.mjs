#!/usr/bin/env node
/* global process, console */
/**
 * Brand folder reader (AJA-4625). Source: decision 0024 in the backend repository (docs/decisions/0024-brand-independence.md), sections 3 and 4.
 *
 * The product code knows no brand name, domain or brand colour. Every visible brand value comes from
 * the brand folder. The folder is `BRAND_DIR`; without it the repository `brand/` folder is used.
 *
 *   brand.env          names and domains (no secrets)
 *   tokens.json        primary colour, accent colour and font
 *   logo.svg           optional main logo
 *   logo-dark.svg      optional dark theme logo
 *   favicon.svg        optional tab icon
 *   retired-names.txt  old names; the brand test searches for them too
 *
 * The browser reads only `brand.json` and the image files. `brand.env` is never served.
 *
 * Usage (deployment): node scripts/brand.mjs write <out-dir>
 * The command writes brand.json and the image files into <out-dir>. The web server serves that folder
 * at `<base>brand/`. The panel bundle itself carries no brand (build once, deploy anywhere).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Keys of brand.env. The brand test reads this list; every key needs a check path. */
export const BRAND_KEYS = ['APP_NAME', 'PRODUCT_NAME', 'BRAND_DOMAIN', 'IDENTITY_DOMAIN'];
/** Keys whose value is a root domain: no scheme, path or port. */
export const DOMAIN_KEYS = ['BRAND_DOMAIN', 'IDENTITY_DOMAIN'];
/** Image files the browser may read. Key: name in brand.json. */
export const BRAND_FILES = { logo: 'logo.svg', logoDark: 'logo-dark.svg', favicon: 'favicon.svg' };
export const BRAND_DOCUMENT = 'brand.json';
export const RETIRED_NAMES = 'retired-names.txt';

const HEX = /^#[0-9a-f]{6}$/;
const DOMAIN =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const FONT = /^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/;
/** WCAG 2.2 AA for normal text. */
export const MIN_CONTRAST = 4.5;

/** Parses brand.env. Rejects unknown, missing and empty keys. */
export function parseBrandEnv(text) {
  const values = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) throw new Error(`brand.env: invalid line: ${line}`);
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!BRAND_KEYS.includes(key)) throw new Error(`brand.env: unknown key ${key}`);
    values[key] = value;
  }
  const result = {};
  for (const key of BRAND_KEYS) {
    const value = values[key];
    if (!value) throw new Error(`brand.env: ${key} is missing or empty`);
    if (DOMAIN_KEYS.includes(key) && !DOMAIN.test(value)) {
      throw new Error(`brand.env: ${key} must be a root domain without scheme, path or port`);
    }
    result[key] = value;
  }
  return result;
}

function channel(v) {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function luminance(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}
/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function hex(value, path) {
  if (typeof value !== 'string' || !HEX.test(value)) {
    throw new Error(`tokens.json: ${path} must be a lowercase #rrggbb colour`);
  }
  return value;
}

/**
 * Parses tokens.json. The light theme primary button has black text on the primary colour,
 * so each primary colour must give at least 4.5:1 with black.
 */
export function parseBrandTokens(text) {
  const data = JSON.parse(text);
  if (data?.schema !== 'brand-tokens/v1')
    throw new Error('tokens.json: schema must be brand-tokens/v1');
  const c = data.color ?? {};
  const color = {
    primary: hex(c.primary, 'color.primary'),
    primaryHover: hex(c.primaryHover, 'color.primaryHover'),
    primaryActive: hex(c.primaryActive, 'color.primaryActive'),
    accent: {
      light: hex(c.accent?.light, 'color.accent.light'),
      dark: hex(c.accent?.dark, 'color.accent.dark'),
    },
  };
  for (const key of ['primary', 'primaryHover', 'primaryActive']) {
    const ratio = contrast(color[key], '#000000');
    if (ratio < MIN_CONTRAST) {
      throw new Error(
        `tokens.json: color.${key} gives ${ratio.toFixed(2)}:1 with the button text; ${MIN_CONTRAST}:1 is needed`,
      );
    }
  }
  const family = data.font?.family;
  if (typeof family !== 'string' || !FONT.test(family)) {
    throw new Error('tokens.json: font.family must be a plain font name');
  }
  return { schema: 'brand-tokens/v1', color, font: { family } };
}

/** SVG elements a logo may use. Anything else, including any prefixed element, is rejected. */
export const SVG_ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'rect',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'title',
  'desc',
  'use',
  'clippath',
  'mask',
  'symbol',
]);
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
/** Prefixed attributes a logo may use. */
const PREFIXED_ATTRIBUTES = new Set(['xmlns:xlink', 'xlink:href', 'xml:space']);

/**
 * Checks a logo SVG with an allow-list. Rejects scripts (also prefixed ones), event handlers,
 * animation, style, CSS escapes, links that are not a local #id, and DOCTYPE or ENTITY.
 * The logo is shown only as an image file, but a person can still open the file directly.
 */
export function checkSvg(text) {
  const fail = (reason) => {
    throw new Error(`unsafe SVG: ${reason}`);
  };
  if (/<!(?:DOCTYPE|ENTITY)/i.test(text)) fail('DOCTYPE or ENTITY');
  if (/<!\[CDATA\[/i.test(text)) fail('CDATA');
  if (text.includes('\\')) fail('backslash escape');
  if (/javascript:/i.test(text)) fail('javascript: link');
  const body = text.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*<\?xml[^>]*\?>/, '');
  if (/<\?/.test(body)) fail('processing instruction');
  let root = '';
  for (const tag of body.matchAll(/<\s*(\/?)\s*([^\s/>]+)([^>]*)>/g)) {
    const [, closing, rawName = '', rest = ''] = tag;
    const name = rawName.toLowerCase();
    if (!SVG_ELEMENTS.has(name)) fail(`element <${rawName}>`);
    if (!root) root = name;
    if (closing) continue;
    for (const attr of rest.matchAll(/([^\s=/]+)\s*=\s*("[^"]*"|'[^']*')/g)) {
      const attrName = (attr[1] ?? '').toLowerCase();
      const value = (attr[2] ?? '').slice(1, -1).trim();
      if (attrName.startsWith('on')) fail('event handler');
      if (attrName === 'style') fail('style attribute');
      if (attrName.includes(':') && !PREFIXED_ATTRIBUTES.has(attrName))
        fail(`attribute ${attrName}`);
      if (attrName === 'xmlns' && value !== SVG_NS) fail('foreign namespace');
      if (attrName === 'xmlns:xlink' && value !== XLINK_NS) fail('foreign xlink namespace');
      if ((attrName === 'href' || attrName === 'xlink:href') && !value.startsWith('#')) {
        fail('link that is not a local #id');
      }
      if (/url\(/i.test(value) && !/^url\(\s*#[\w-]+\s*\)$/i.test(value)) {
        fail('url() that is not a local #id');
      }
    }
  }
  if (root !== 'svg') fail('not an SVG file');
}

/** Reads and checks a brand folder. */
export function readBrand(dir) {
  const env = parseBrandEnv(readFileSync(join(dir, 'brand.env'), 'utf8'));
  const tokens = parseBrandTokens(readFileSync(join(dir, 'tokens.json'), 'utf8'));
  const files = {};
  for (const [key, name] of Object.entries(BRAND_FILES)) {
    const path = join(dir, name);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    try {
      checkSvg(text);
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
    files[key] = text;
  }
  const retiredPath = join(dir, RETIRED_NAMES);
  const retiredNames = existsSync(retiredPath)
    ? readFileSync(retiredPath, 'utf8')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '' && !line.startsWith('#'))
    : [];
  return { env, tokens, files, retiredNames };
}

/** The document the browser reads. Only display values; no domains. */
export function brandDocument(brand) {
  const files = {};
  for (const [key, name] of Object.entries(BRAND_FILES)) {
    if (brand.files[key] !== undefined) files[key] = name;
  }
  return {
    schema: 'brand/v1',
    appName: brand.env.APP_NAME,
    productName: brand.env.PRODUCT_NAME,
    tokens: brand.tokens,
    files,
  };
}

/** `BRAND_DIR` relative to `root`, or `<root>/brand`. */
export function resolveBrandDir(env, root) {
  const value = env.BRAND_DIR;
  if (!value) return join(root, 'brand');
  return isAbsolute(value) ? value : resolve(root, value);
}

/** Writes brand.json and the image files into `out`. Returns the written file names. */
export function writeBrand(dir, out) {
  // A brand source folder never receives browser files. Example: writing into brand/ itself.
  if (existsSync(join(out, 'brand.env'))) {
    throw new Error(`${out} is a brand source folder; choose an empty output folder`);
  }
  const brand = readBrand(dir);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, BRAND_DOCUMENT), `${JSON.stringify(brandDocument(brand), null, 2)}\n`);
  const written = [BRAND_DOCUMENT];
  for (const [key, name] of Object.entries(BRAND_FILES)) {
    if (brand.files[key] === undefined) continue;
    writeFileSync(join(out, name), brand.files[key]);
    written.push(name);
  }
  return written;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const [command, out] = process.argv.slice(2);
  const dir = resolveBrandDir(process.env, root);
  try {
    if (command === 'write' && out) {
      console.log(`Brand files written: ${writeBrand(dir, resolve(out)).join(', ')}`);
    } else if (command === 'check') {
      readBrand(dir);
      console.log(`Brand folder is valid: ${dir}`);
    } else {
      console.error('Usage: node scripts/brand.mjs check | write <out-dir>');
      process.exit(2);
    }
  } catch (error) {
    console.error(`Brand folder error (${dir}): ${error.message}`);
    process.exit(1);
  }
}
