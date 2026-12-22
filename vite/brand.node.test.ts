// @vitest-environment node
// Brand folder reader and server (AJA-4625, decision 0024 sections 3.2 and 4).
import { mkdtempSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  BRAND_KEYS,
  brandDocument,
  checkSvg,
  parseBrandEnv,
  parseBrandTokens,
  readBrand,
  resolveBrandDir,
  writeBrand,
} from '../scripts/brand.mjs';
import { brandMiddleware } from './brand-plugin';

const ROOT = join(import.meta.dirname, '..');
const DEFAULT_DIR = join(ROOT, 'brand');
const EXAMPLE_DIR = join(ROOT, 'examples', 'brand');

const temps: string[] = [];
function tempCopy(from: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'brand-'));
  temps.push(dir);
  cpSync(from, dir, { recursive: true });
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('brand.env reader', () => {
  it('reads every key', () => {
    const env = parseBrandEnv(
      '# note\nAPP_NAME=Ornek Uygulama\nPRODUCT_NAME=Ornek Giris\nBRAND_DOMAIN=a.example.test\nIDENTITY_DOMAIN=b.example.test\n',
    );
    expect(env).toEqual({
      APP_NAME: 'Ornek Uygulama',
      PRODUCT_NAME: 'Ornek Giris',
      BRAND_DOMAIN: 'a.example.test',
      IDENTITY_DOMAIN: 'b.example.test',
    });
    expect(Object.keys(env)).toEqual([...BRAND_KEYS]);
  });

  it('rejects a missing, empty or unknown key', () => {
    expect(() => parseBrandEnv('APP_NAME=x\n')).toThrow(/PRODUCT_NAME/);
    expect(() =>
      parseBrandEnv('APP_NAME=\nPRODUCT_NAME=y\nBRAND_DOMAIN=a.test\nIDENTITY_DOMAIN=b.test\n'),
    ).toThrow(/APP_NAME/);
    expect(() =>
      parseBrandEnv(
        'APP_NAME=x\nPRODUCT_NAME=y\nBRAND_DOMAIN=a.test\nIDENTITY_DOMAIN=b.test\nSECRET=z\n',
      ),
    ).toThrow(/SECRET/);
  });

  it('rejects a domain with a scheme, a path or a port', () => {
    for (const bad of ['https://a.test', 'a.test/x', 'a.test:8080']) {
      expect(() =>
        parseBrandEnv(`APP_NAME=x\nPRODUCT_NAME=y\nBRAND_DOMAIN=${bad}\nIDENTITY_DOMAIN=b.test\n`),
      ).toThrow(/BRAND_DOMAIN/);
    }
  });
});

describe('tokens.json reader', () => {
  // Values of the example brand; this file writes no brand colour.
  const valid = readBrand(EXAMPLE_DIR).tokens;

  it('reads the colours and the font', () => {
    expect(parseBrandTokens(JSON.stringify(valid))).toEqual(valid);
  });

  it('rejects a colour that is not #rrggbb', () => {
    const bad = { ...valid, color: { ...valid.color, primary: 'red' } };
    expect(() => parseBrandTokens(JSON.stringify(bad))).toThrow(/color.primary/);
  });

  it('rejects a primary colour whose button text stays under 4.5:1', () => {
    // The light theme button text is black. A dark primary colour gives too little contrast.
    const bad = { ...valid, color: { ...valid.color, primary: '#1a1a40' } };
    expect(() => parseBrandTokens(JSON.stringify(bad))).toThrow(/4\.5/);
  });

  it('rejects an unsafe font name', () => {
    const bad = { ...valid, font: { family: "x'; }" } };
    expect(() => parseBrandTokens(JSON.stringify(bad))).toThrow(/font.family/);
  });
});

describe('SVG check', () => {
  it('accepts a drawing with groups, gradients and a local link', () => {
    expect(() =>
      checkSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 2 2"><title>Logo</title><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient></defs><g fill="url(#g)"><path d="M0 0h2v2z"/><use xlink:href="#g"/></g></svg>',
      ),
    ).not.toThrow();
  });

  it('accepts a plain drawing', () => {
    expect(() =>
      checkSvg('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>'),
    ).not.toThrow();
  });

  it.each([
    ['script', '<svg><script>alert(1)</script></svg>'],
    ['event handler', '<svg onload="alert(1)"></svg>'],
    ['external link', '<svg><image href="https://x.test/a.png"/></svg>'],
    ['xlink', '<svg><use xlink:href="http://x.test/a.svg#a"/></svg>'],
    ['css url', '<svg><rect style="fill:url(https://x.test/a)"/></svg>'],
    ['foreign object', '<svg><foreignObject></foreignObject></svg>'],
    ['entity', '<!DOCTYPE svg [<!ENTITY a "b">]><svg></svg>'],
    [
      'prefixed script',
      '<svg xmlns="http://www.w3.org/2000/svg"><s:script xmlns:s="http://www.w3.org/2000/svg">1</s:script></svg>',
    ],
    ['html script', '<svg><h:script xmlns:h="http://www.w3.org/1999/xhtml">1</h:script></svg>'],
    ['animation', '<svg><a><set attributeName="href" to="javascript:alert(1)"/></a></svg>'],
    ['animate', '<svg><animate attributeName="href" values="x"/></svg>'],
    ['style element', '<svg><style>rect{fill:red}</style></svg>'],
    ['style attribute', '<svg><rect style="fill:red"/></svg>'],
    ['css escape', '<svg><rect fill="\\75 rl(x)"/></svg>'],
    ['unknown element', '<svg><iframe/></svg>'],
    ['data link', '<svg><use href="data:image/svg+xml,x"/></svg>'],
  ])('rejects %s', (_label, svg) => {
    expect(() => checkSvg(svg)).toThrow();
  });
});

describe('brand folder', () => {
  it('the repository brand folder is valid', () => {
    const brand = readBrand(DEFAULT_DIR);
    expect(brand.env.APP_NAME.length).toBeGreaterThan(0);
    expect(brand.env.PRODUCT_NAME.length).toBeGreaterThan(0);
  });

  it('the example brand folder is valid and differs from the default', () => {
    const own = readBrand(DEFAULT_DIR);
    const example = readBrand(EXAMPLE_DIR);
    expect(example.env.APP_NAME).not.toBe(own.env.APP_NAME);
    expect(example.tokens.color.primary).not.toBe(own.tokens.color.primary);
    expect(example.files.logo).toBeDefined();
  });

  it('BRAND_DIR selects the folder; the default is brand/', () => {
    expect(resolveBrandDir({}, ROOT)).toBe(DEFAULT_DIR);
    expect(resolveBrandDir({ BRAND_DIR: 'examples/brand' }, ROOT)).toBe(EXAMPLE_DIR);
  });

  it('rejects an unsafe logo file', () => {
    const dir = tempCopy(EXAMPLE_DIR);
    writeFileSync(join(dir, 'logo.svg'), '<svg><script>1</script></svg>');
    expect(() => readBrand(dir)).toThrow(/logo.svg/);
  });

  it('the browser document carries only the display values', () => {
    const doc = brandDocument(readBrand(EXAMPLE_DIR));
    expect(doc).toEqual({
      schema: 'brand/v1',
      appName: 'Ornek Uygulama',
      productName: 'Ornek Giris',
      tokens: readBrand(EXAMPLE_DIR).tokens,
      files: { logo: 'logo.svg', favicon: 'favicon.svg' },
    });
    expect(JSON.stringify(doc)).not.toContain('example.test');
  });

  it('writeBrand writes the browser files for a deployment', () => {
    const out = mkdtempSync(join(tmpdir(), 'brand-out-'));
    temps.push(out);
    const written = writeBrand(EXAMPLE_DIR, out);
    expect(written.sort()).toEqual(['brand.json', 'favicon.svg', 'logo.svg']);
  });

  it('writeBrand refuses to write into a brand source folder', () => {
    const dir = tempCopy(EXAMPLE_DIR);
    expect(() => writeBrand(EXAMPLE_DIR, dir)).toThrow(/source folder/);
  });
});

describe('brand server', () => {
  function call(dir: string, url: string) {
    const handler = brandMiddleware({ base: '/panel/', dir: () => dir });
    const res = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      body: '' as string | Buffer,
    };
    let passed = false;
    handler(
      { url } as never,
      {
        setHeader: (k: string, v: string) => {
          res.headers[k.toLowerCase()] = v;
        },
        end: (body?: string | Buffer) => {
          res.body = body ?? '';
        },
        set statusCode(code: number) {
          res.statusCode = code;
        },
      } as never,
      () => {
        passed = true;
      },
    );
    return { ...res, passed };
  }

  it('serves brand.json from the brand folder', () => {
    const res = call(EXAMPLE_DIR, '/panel/brand/brand.json');
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(JSON.parse(String(res.body)).appName).toBe('Ornek Uygulama');
  });

  it('serves the logo as an image with a locked-down policy', () => {
    const res = call(EXAMPLE_DIR, '/panel/brand/logo.svg');
    expect(res.headers['content-type']).toBe('image/svg+xml');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(String(res.body)).toContain('<svg');
  });

  it('does not serve brand.env, tokens.json or a missing logo', () => {
    for (const path of ['brand.env', 'tokens.json', 'retired-names.txt', '../package.json']) {
      expect(call(EXAMPLE_DIR, `/panel/brand/${path}`).statusCode).toBe(404);
    }
    expect(call(DEFAULT_DIR, '/panel/brand/logo-dark.svg').statusCode).toBe(404);
  });

  it('passes other paths on', () => {
    expect(call(EXAMPLE_DIR, '/panel/index.html').passed).toBe(true);
  });

  it('reads the folder on every request', () => {
    const dir = tempCopy(EXAMPLE_DIR);
    writeFileSync(
      join(dir, 'brand.env'),
      'APP_NAME=Yeni\nPRODUCT_NAME=G\nBRAND_DOMAIN=a.test\nIDENTITY_DOMAIN=b.test\n',
    );
    expect(JSON.parse(String(call(dir, '/panel/brand/brand.json').body)).appName).toBe('Yeni');
  });
});
