// @vitest-environment node
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { computeBuildMetrics, readBuildSizes } from '../../scripts/size-budget.mjs';
import { E2E_ENV } from '../../vite/e2e-env.ts';
import { DEFAULT_IDP_URL } from '../api/config';

/** Text that appears only on the demo page. It must not be in the production bundle. */
const DEMO_PAGE_MARKER = 'Arayüz temeli hazır';

/** Traces of the MSW library in a bundle: registration call, log prefix and worker file name. */
const MSW_MARKERS = ['setupWorker', '[MSW]', 'mockServiceWorker'];

/** Demo route: `/_demo/<work-item>`. The prefix itself (`/_demo/`) may remain in the router. */
const DEMO_ROUTE = /\/_demo\/[\w-]+/;

/** Chunk names of the demo pages. The production output must contain no files with these names. */
const DEMO_CHUNK = /^(DemoPage|ControlsDemoPage|DialogDemoPage)-/;

/**
 * Example domain names (`*.example.test`). The mock server and e2e values use them.
 * They do not enter the production bundle.
 */
const SAMPLE_HOST = /[\w.-]+\.example\.test/;

const DEV_ENV = {
  VITE_DEV_BACKEND: 'https://build-test-backend.example.test',
  VITE_DEV_SITE_NAME: 'build-test-tenant.example.test',
};

/**
 * Lazy chunks: the shell (`import()` in `App.tsx`; chunk name is `shell-` or `ShellApp-`),
 * the router and the icon library. None of them may be in the list index.html loads immediately.
 */
const LAZY_CHUNKS = [
  { name: 'kabuk', test: /^(shell|ShellApp)-/ },
  { name: 'yönlendirici', test: /^router-/ },
  { name: 'ikonlar', test: /^icons-/ },
  { name: 'Ant Design X', test: /^antd-x-/ },
  // The G-137 help panel loads when its tab is first opened.
  { name: 'yardım paneli', test: /^HelpPanel-/ },
  { name: 'yardım panelinin ortak denetimleri', test: /^shared-controls-/ },
];

let outDir = '';
const chunkModules = new Map<string, string[]>();

async function buildProduction(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'atonota-uretim-'));
  const saved = { mocks: process.env.VITE_API_MOCKS, nodeEnv: process.env.NODE_ENV };
  const savedBackend = process.env.VITE_DEV_BACKEND;
  const savedSiteName = process.env.VITE_DEV_SITE_NAME;
  delete process.env.VITE_API_MOCKS;
  Object.assign(process.env, DEV_ENV);
  // Vitest sets NODE_ENV to `test`. A real production build uses `production`.
  process.env.NODE_ENV = 'production';
  try {
    const result = await build({
      logLevel: 'silent',
      mode: 'production',
      build: { outDir: dir, emptyOutDir: true },
    });
    for (const output of [result].flat()) {
      if (!('output' in output)) throw new Error('Expected a production build, not a watcher.');
      for (const chunk of output.output) {
        if (chunk.type === 'chunk') chunkModules.set(chunk.fileName, chunk.moduleIds);
      }
    }
  } finally {
    if (savedBackend === undefined) delete process.env.VITE_DEV_BACKEND;
    else process.env.VITE_DEV_BACKEND = savedBackend;
    if (savedSiteName === undefined) delete process.env.VITE_DEV_SITE_NAME;
    else process.env.VITE_DEV_SITE_NAME = savedSiteName;
    if (saved.mocks === undefined) delete process.env.VITE_API_MOCKS;
    else process.env.VITE_API_MOCKS = saved.mocks;
    process.env.NODE_ENV = saved.nodeEnv;
  }
  return dir;
}

function assetFiles(dir: string, ext: string): string[] {
  return readdirSync(join(dir, 'assets')).filter((name) => name.endsWith(ext));
}

/** Files index.html loads immediately: script and modulepreload links. */
function initialAssets(dir: string): string[] {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(?:\/panel)?\/?(assets\/[^"]+)"/g)].map(
    (m) => m[1]!,
  );
  return [...new Set(refs)];
}

beforeAll(async () => {
  outDir = await buildProduction();
}, 120_000);

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

describe('üretim derlemesi (vite build)', () => {
  it('varlıklar /panel/ yolundan yüklenir (canlı panel yolu)', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(ref, ref).toMatch(/^\/panel\/assets\//);
    expect(initialAssets(outDir).length).toBe(refs.length);
    for (const name of assetFiles(outDir, '.css')) {
      const css = readFileSync(join(outDir, 'assets', name), 'utf8');
      for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) {
        if (url!.startsWith('data:')) continue;
        expect(url, `${name}: ${url}`).toMatch(/^(\/panel\/assets\/|\.\/)/);
      }
    }
  });

  it('geliştirme sunucusu ayarlarını içermez', () => {
    for (const name of assetFiles(outDir, '.js')) {
      const contents = readFileSync(join(outDir, 'assets', name), 'utf8');
      for (const [key, value] of Object.entries(DEV_ENV)) {
        expect(contents.includes(value), `${name}: ${key}`).toBe(false);
      }
    }
  });

  it('e2e kipinin Keycloak kökü üretim varsayılanıyla aynıdır', () => {
    // e2e mode uses the AtonotA Login URL. Browser tests intercept requests to this domain.
    expect(E2E_ENV.VITE_IDP_URL).toBe(DEFAULT_IDP_URL);
  });

  it('örnek alan adlarını içermez', () => {
    const scripts = assetFiles(outDir, '.js').map((name) => join('assets', name));
    for (const name of [...scripts, ...readdirSync(outDir)]) {
      const path = join(outDir, name);
      if (!statSync(path).isFile()) continue;
      const text = readFileSync(path, 'utf8');
      expect(text.match(SAMPLE_HOST)?.[0], `${name}: örnek alan adı`).toBeUndefined();
    }
  });

  it('ships the push worker separately from the initial page', () => {
    expect(existsSync(join(outDir, 'panel-push.js'))).toBe(true);
    expect(initialAssets(outDir)).not.toContain('panel-push.js');
    expect(readFileSync(join(outDir, 'index.html'), 'utf8')).not.toContain('panel-push.js');
  });

  it('deneme sayfasını ve sahte sunucuyu içermez', () => {
    expect(existsSync(join(outDir, 'mockServiceWorker.js'))).toBe(false);
    for (const name of assetFiles(outDir, '.js')) {
      const text = readFileSync(join(outDir, 'assets', name), 'utf8');
      expect(text.includes(DEMO_PAGE_MARKER), `${name}: deneme sayfası metni`).toBe(false);
      expect(text.match(DEMO_ROUTE)?.[0], `${name}: deneme rotası`).toBeUndefined();
      // The MSW library does not enter the bundle either: no worker registration, library log prefix or worker file name.
      for (const marker of MSW_MARKERS) {
        expect(text.includes(marker), `${name}: sahte sunucu izi "${marker}"`).toBe(false);
      }
    }
  });

  it('deneme sayfalarının parçalarını içermez', () => {
    const files = readdirSync(join(outDir, 'assets'));
    expect(files.filter((name) => DEMO_CHUNK.test(name))).toEqual([]);
  });

  it('koleksiyon ve kayıt kaynağı zinciri ilk yükte değildir (orkestratör eki: ilk yük paketi)', () => {
    // These strings appear only in the collection model and the record adapter.
    const markers = ['Kayıt tanımı desteklenmiyor.', 'Alan adı yineleniyor.', 'RecordApiError'];
    for (const name of initialAssets(outDir).filter((file) => file.endsWith('.js'))) {
      const text = readFileSync(join(outDir, name), 'utf8');
      for (const marker of markers) {
        expect(text.includes(marker), `${name}: ilk yükte "${marker}"`).toBe(false);
      }
    }
  });

  it('paket rotalara ve kitaplıklara göre parçalıdır; kabuk, yönlendirici ve ikonlar ilk yükte değildir', () => {
    const js = assetFiles(outDir, '.js');
    const initial = initialAssets(outDir).filter((p) => p.endsWith('.js'));
    expect(initial.length).toBeGreaterThan(0);
    const lazy = js.filter((name) => !initial.includes(`assets/${name}`));
    // At least three lazy chunks: shell, router and icons (the shell is fetched once the session is set up).
    expect(lazy.length, lazy.join(', ')).toBeGreaterThanOrEqual(3);
    for (const chunk of LAZY_CHUNKS) {
      expect(
        js.some((name) => chunk.test.test(name)),
        `${chunk.name} parçası üretilir`,
      ).toBe(true);
      expect(
        initial.some((p) => chunk.test.test(p.replace(/^assets\//, ''))),
        `${chunk.name} parçası ilk yükte değildir`,
      ).toBe(false);
    }
    // antd components are split by where they are used. React stays separate.
    expect(js.some((name) => name.startsWith('react-'))).toBe(true);
    const total = js.reduce((sum, name) => sum + statSync(join(outDir, 'assets', name)).size, 0);
    const initialBytes = initial.reduce((sum, p) => sum + statSync(join(outDir, p)).size, 0);
    expect(initialBytes).toBeLessThan(total);
  });

  it('parçalar birbirini döngüyle çağırmaz (panel boş açılmaz)', () => {
    // A cycle between chunks can run one of them before React is ready. The page then stays blank.
    // Known cycle: the AI page and Ant Design X. They load after the shell and use each other only
    // inside functions. Do not add names here. Fix the chunk groups in vite.config.ts instead.
    const known = /^(AiStudioPage|LocalizedXProvider|antd-x)-/;
    const imports = new Map(
      assetFiles(outDir, '.js').map((name) => {
        const text = readFileSync(join(outDir, 'assets', name), 'utf8');
        return [
          name,
          [...text.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)].map((m) => m[1]!),
        ] as const;
      }),
    );
    const reaches = (start: string): boolean => {
      const seen = new Set<string>();
      const queue = [...(imports.get(start) ?? [])];
      for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
        if (name === start) return true;
        if (seen.has(name)) continue;
        seen.add(name);
        queue.push(...(imports.get(name) ?? []));
      }
      return false;
    };
    expect([...imports.values()].flat().length).toBeGreaterThan(0);
    expect([...imports.keys()].filter((name) => reaches(name) && !known.test(name))).toEqual([]);
  });

  it('giriş ekranı tablo kodunu indirmez (antd-initial parçası yalnız giriş modüllerini taşır)', () => {
    // The rc-table internal hook name survives minification. Tables are needed only on lazy pages.
    for (const name of initialAssets(outDir).filter((file) => file.endsWith('.js'))) {
      const text = readFileSync(join(outDir, name), 'utf8');
      expect(text.includes('rc-table-internal-hook'), `${name}: ilk yükte tablo kodu`).toBe(false);
    }
    // Login screen antd modules have their own group (two chunks). See vite.config.ts `antd-initial`.
    expect(initialAssets(outDir).some((p) => /^assets\/antd-initial-/.test(p))).toBe(true);
  });

  it('loads the form engine only with the pages that use it', () => {
    const initial = new Set(initialAssets(outDir));
    const forms = [...chunkModules].filter(([, ids]) =>
      ids.some((id) => id.endsWith('/rc-field-form/es/useForm.js')),
    );
    expect(forms.length).toBeGreaterThan(0);
    expect(forms.filter(([file]) => initial.has(file))).toEqual([]);
  });

  it('ships the dialog and message components without unused overlay APIs', () => {
    const modules = [...chunkModules.values()].flat();
    const bundled = (path: string) => modules.some((id) => id.endsWith(`/antd/es/${path}`));
    expect(bundled('message/useMessage.js')).toBe(true);
    expect(bundled('modal/Modal.js')).toBe(true);
    expect(bundled('notification/useNotification.js')).toBe(false);
    expect(bundled('modal/useModal/index.js')).toBe(false);
    expect(bundled('modal/confirm.js')).toBe(false);
  });

  it('ships the ordinary table without the unused virtual renderer', () => {
    const modules = [...chunkModules.values()].flat();
    expect(modules.some((id) => id.endsWith('/rc-table/es/Table.js'))).toBe(true);
    expect(modules.filter((id) => id.includes('/rc-table/es/VirtualTable/'))).toEqual([]);
  });

  it('initial JS chunks do not import each other in a cycle (AJA-3891)', () => {
    // A cycle between chunks runs one chunk before the other is ready. The page then stays blank
    // with "E is not a function". The browser gate (npm run perf:budget) opens the page as well.
    // Scope: the chunks index.html loads. Lazy chunks are not checked here.
    const names = initialAssets(outDir)
      .filter((file) => file.endsWith('.js'))
      .map((file) => file.replace(/^assets\//, ''));
    const imports = new Map<string, string[]>();
    for (const name of names) {
      const text = readFileSync(join(outDir, 'assets', name), 'utf8');
      const refs = [...text.matchAll(/(?:from|import)\s*["'`]\.\/([^"'`]+\.js)["'`]/g)].map(
        (m) => m[1]!,
      );
      imports.set(
        name,
        [...new Set(refs)].filter((ref) => names.includes(ref)),
      );
    }
    const cycles: string[] = [];
    const done = new Set<string>();
    const walk = (name: string, trail: string[]): void => {
      if (trail.includes(name)) {
        cycles.push([...trail.slice(trail.indexOf(name)), name].join(' -> '));
        return;
      }
      if (done.has(name)) return;
      for (const next of imports.get(name) ?? []) walk(next, [...trail, name]);
      done.add(name);
    };
    for (const name of names) walk(name, []);
    expect(cycles).toEqual([]);
  });

  it('the complete production build stays within both gzip totals', () => {
    const { limits } = JSON.parse(
      readFileSync(join(process.cwd(), 'scripts', 'size-budget.json'), 'utf8'),
    );
    const manifest = JSON.parse(readFileSync(join(outDir, '.vite', 'manifest.json'), 'utf8'));
    const { total } = computeBuildMetrics(manifest, readBuildSizes(outDir));
    expect
      .soft(total.js.gzipBytes, 'Total JS gzip bytes')
      .toBeLessThanOrEqual(limits.totalJsGzipBytes);
    expect
      .soft(total.all.gzipBytes, 'Total gzip bytes')
      .toBeLessThanOrEqual(limits.totalAllGzipBytes);
  });

  it('every JS chunk stays within the single-chunk size limit (scripts/size-budget.json)', () => {
    // The size gate (npm run perf:budget) measures gzip level 9. The antd-initial group must split
    // into pieces under the limit. Only the system architect raises the limit.
    const budget = JSON.parse(
      readFileSync(join(process.cwd(), 'scripts', 'size-budget.json'), 'utf8'),
    ) as { limits: { singleJsGzipBytes: number } };
    const limit = budget.limits.singleJsGzipBytes;
    for (const name of readdirSync(join(outDir, 'assets')).filter((f) => f.endsWith('.js'))) {
      const gzip = gzipSync(readFileSync(join(outDir, 'assets', name)), { level: 9 }).length;
      expect(gzip, `${name}: ${gzip} B gzip, limit ${limit} B`).toBeLessThanOrEqual(limit);
    }
  });
});
