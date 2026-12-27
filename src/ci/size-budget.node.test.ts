// @vitest-environment node
// Tests for the bundle size budget gate (AJA-1570).
//
// Rules: docs/standards/headless-frontend-standartlari.md, section 14, BY-1 and BY-2.
// - Initial load, the largest single chunk and the total are measured separately.
// - Compressed size (gzip) and real network transfer are written separately.
// - A shared chunk is counted once.
// - When a limit is exceeded the gate fails (exit code 1).
// The limits live in one file: scripts/size-budget.json.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterEach, describe, expect, it } from 'vitest';

import {
  computeBuildMetrics,
  evaluateBudget,
  evaluatePageOpen,
  formatBudgetReport,
  measureEngine,
  readBudgetFile,
  readBuildSizes,
  reducedDataFontProblems,
  TRANSFER_PROFILES,
  transferKey,
  transferWidths,
} from '../../scripts/size-budget.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'initial-load.mjs');
const BUDGET_FILE = join(ROOT, 'scripts', 'size-budget.json');

const manifest = {
  'index.html': {
    file: 'assets/index.js',
    isEntry: true,
    imports: ['_react.js', '_shared.js'],
    dynamicImports: ['src/pages/Report.tsx'],
    css: ['assets/index.css'],
    assets: ['assets/outfit.woff2'],
  },
  '_react.js': { file: 'assets/react.js' },
  '_shared.js': { file: 'assets/shared.js', imports: ['_react.js'] },
  'src/pages/Report.tsx': {
    file: 'assets/report.js',
    isDynamicEntry: true,
    imports: ['_shared.js'],
    css: ['assets/report.css'],
  },
};

const sizes = {
  'index.html': { rawBytes: 900, gzipBytes: 400 },
  'assets/index.js': { rawBytes: 10_000, gzipBytes: 4_000 },
  'assets/index.css': { rawBytes: 3_000, gzipBytes: 1_000 },
  'assets/react.js': { rawBytes: 140_000, gzipBytes: 45_000 },
  'assets/shared.js': { rawBytes: 20_000, gzipBytes: 7_000 },
  'assets/report.js': { rawBytes: 60_000, gzipBytes: 20_000 },
  'assets/report.css': { rawBytes: 5_000, gzipBytes: 1_500 },
  'assets/outfit.woff2': { rawBytes: 30_000, gzipBytes: 30_000 },
};

describe('computeBuildMetrics', () => {
  it('measures initial load, single chunk and total separately, raw and gzip', () => {
    const metrics = computeBuildMetrics(manifest, sizes);

    // Initial load: HTML + entry + static imports. react.js is imported twice but counted once.
    // The lazy report page is not part of the initial load.
    expect(metrics.initial.js).toEqual({ rawBytes: 170_000, gzipBytes: 56_000 });
    expect(metrics.initial.css).toEqual({ rawBytes: 3_000, gzipBytes: 1_000 });
    expect(metrics.initial.all.gzipBytes).toBe(400 + 56_000 + 1_000 + 30_000);
    expect(metrics.initial.files).not.toContain('assets/report.js');

    expect(metrics.single.js).toEqual({
      file: 'assets/react.js',
      rawBytes: 140_000,
      gzipBytes: 45_000,
    });
    expect(metrics.single.css.file).toBe('assets/report.css');

    expect(metrics.total.js.gzipBytes).toBe(4_000 + 45_000 + 7_000 + 20_000);
    expect(metrics.total.all.rawBytes).toBe(
      Object.values(sizes).reduce((sum, s) => sum + s.rawBytes, 0),
    );
  });
});

describe('evaluateBudget', () => {
  const metrics = computeBuildMetrics(manifest, sizes);
  const roomy = {
    initialJsGzipBytes: 60_000,
    initialCssGzipBytes: 2_000,
    initialAllGzipBytes: 100_000,
    singleJsGzipBytes: 50_000,
    singleCssGzipBytes: 2_000,
    totalJsGzipBytes: 80_000,
    totalAllGzipBytes: 120_000,
    initialTransferBytes: 100_000,
  };

  it('passes when every value is within its limit', () => {
    const result = evaluateBudget(metrics, { '/': 90_000 }, roomy);
    expect(result.violations).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('fails when a gzip limit is exceeded', () => {
    const result = evaluateBudget(metrics, null, { ...roomy, singleJsGzipBytes: 44_999 });
    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]).toContain('singleJsGzipBytes');
  });

  it('fails when the real transfer of a path exceeds its limit', () => {
    const result = evaluateBudget(metrics, { '/': 100_001 }, roomy);
    expect(result.ok).toBe(false);
    expect(result.violations[0]).toContain('initialTransferBytes');
  });

  it('fails when a limit is missing, so a typo cannot switch a check off', () => {
    const { totalJsGzipBytes: _omit, ...partial } = roomy;
    const result = evaluateBudget(metrics, null, partial);
    expect(result.ok).toBe(false);
    expect(result.violations[0]).toContain('totalJsGzipBytes');
  });
});

// Wide-screen chunk (AJA-3670, design document AJA-3605 section 7).
// The app loads the shell lazily; the shell loads the wide chunk lazily only on a wide screen.
// Phone first open = entry + shell with their static imports. The wide chunk is not part of it.
// Wide chunk = files the wide entry needs that the phone has not loaded yet. A shared file is counted once.
const shellManifest = {
  'index.html': {
    file: 'assets/index.js',
    isEntry: true,
    imports: ['_react.js'],
    dynamicImports: ['src/shell/index.ts'],
    css: ['assets/index.css'],
  },
  '_react.js': { file: 'assets/react.js' },
  '_ui.js': { file: 'assets/ui.js', imports: ['_react.js'] },
  '_motion.js': { file: 'assets/motion.js' },
  'src/shell/index.ts': {
    file: 'assets/shell.js',
    isDynamicEntry: true,
    imports: ['_react.js', '_ui.js'],
    dynamicImports: ['src/shell/wide/index.ts'],
    css: ['assets/shell.css'],
  },
  'src/shell/wide/index.ts': {
    file: 'assets/wide.js',
    isDynamicEntry: true,
    imports: ['_ui.js', '_motion.js'],
    css: ['assets/wide.css'],
  },
};
const shellSizes = {
  'index.html': { rawBytes: 900, gzipBytes: 400 },
  'assets/index.js': { rawBytes: 10_000, gzipBytes: 4_000 },
  'assets/index.css': { rawBytes: 3_000, gzipBytes: 1_000 },
  'assets/react.js': { rawBytes: 140_000, gzipBytes: 45_000 },
  'assets/ui.js': { rawBytes: 30_000, gzipBytes: 9_000 },
  'assets/motion.js': { rawBytes: 6_000, gzipBytes: 2_000 },
  'assets/shell.js': { rawBytes: 40_000, gzipBytes: 12_000 },
  'assets/shell.css': { rawBytes: 4_000, gzipBytes: 1_200 },
  'assets/wide.js': { rawBytes: 15_000, gzipBytes: 5_000 },
  'assets/wide.css': { rawBytes: 2_000, gzipBytes: 600 },
};
const roomyLimits = {
  initialJsGzipBytes: 100_000,
  initialCssGzipBytes: 10_000,
  initialAllGzipBytes: 200_000,
  singleJsGzipBytes: 50_000,
  singleCssGzipBytes: 10_000,
  totalJsGzipBytes: 200_000,
  totalAllGzipBytes: 300_000,
  initialTransferBytes: 200_000,
};

describe('wide-screen chunk (AJA-3670)', () => {
  const metrics = computeBuildMetrics(shellManifest, shellSizes);

  it('measures the wide chunk files the phone has not loaded, shared files once', () => {
    // ui.js is shared with the shell: the phone already has it, so it is not part of the wide chunk.
    expect(metrics.wide?.files.sort()).toEqual(
      ['assets/motion.js', 'assets/wide.css', 'assets/wide.js'].sort(),
    );
    expect(metrics.wide?.js).toEqual({ rawBytes: 21_000, gzipBytes: 7_000 });
    expect(metrics.wide?.css).toEqual({ rawBytes: 2_000, gzipBytes: 600 });
  });

  it('measures phone first open as entry plus shell, without the wide chunk', () => {
    expect(metrics.phone.files).toContain('assets/shell.js');
    expect(metrics.phone.files).not.toContain('assets/wide.js');
    expect(metrics.phone.files).not.toContain('assets/motion.js');
    expect(metrics.phone.js.gzipBytes).toBe(4_000 + 45_000 + 9_000 + 12_000);
    expect(metrics.phone.css.gzipBytes).toBe(1_000 + 1_200);
    expect(metrics.phone.all.gzipBytes).toBe(400 + 70_000 + 2_200);
  });

  it('has no wide chunk when the build has no wide entry', () => {
    expect(computeBuildMetrics(manifest, sizes).wide).toBeNull();
  });

  it('shows the wide chunk on its own rows and enforces a wide limit once it exists', () => {
    const open = evaluateBudget(metrics, null, roomyLimits);
    const rows = open.checks.filter((c) => c.id.startsWith('wide'));
    expect(rows.map((c) => c.id)).toEqual(['wideJsGzipBytes', 'wideCssGzipBytes']);
    // No limit yet: the architect has not decided. The row is reported, the gate does not fail.
    expect(rows.every((c) => c.limitBytes === null && c.ok)).toBe(true);
    expect(open.ok).toBe(true);
    expect(formatBudgetReport(open)).toMatch(/Geniş parça JS: 7\.0 KB, sınır önerisi bekliyor/);

    const strict = evaluateBudget(metrics, null, { ...roomyLimits, wideJsGzipBytes: 6_999 });
    expect(strict.ok).toBe(false);
    expect(strict.violations[0]).toContain('wideJsGzipBytes');
  });

  it('reports phone first open with the before and the new value and the difference', () => {
    const before = {
      commit: 'abc1234',
      phoneInitialJsGzipBytes: 75_000,
      phoneInitialCssGzipBytes: 2_800,
      phoneInitialAllGzipBytes: 78_200,
    };
    const result = evaluateBudget(metrics, null, roomyLimits, before);
    const report = formatBudgetReport(result);
    expect(report).toContain(
      'Telefon ilk açılışı JS (gzip): önceki 75.0 KB, yeni 70.0 KB, fark -5.0 KB',
    );
    expect(report).toContain(
      'Telefon ilk açılışı CSS (gzip): önceki 2.8 KB, yeni 2.2 KB, fark -0.6 KB',
    );
    expect(report).toContain('önceki ölçüm abc1234');
  });

  it('labels real transfer with the screen width', () => {
    const result = evaluateBudget(
      metrics,
      { '/ @ 360 px': 1_000, '/ @ 1280 px': 2_000 },
      roomyLimits,
    );
    const labels = result.checks.filter((c) => c.id === 'initialTransferBytes').map((c) => c.label);
    expect(labels).toEqual(['Gerçek aktarım, / @ 360 px', 'Gerçek aktarım, / @ 1280 px']);
  });
});

// Capability profile engine (AJA-3826, architect decision AJA-3821): 3072 bytes gzip.
// The engine is bundled on its own from src/adaptive/index.ts, so the value does not depend on
// which chunk the app build puts it in.
describe('capability profile engine (AJA-3826)', () => {
  const engine = { rawBytes: 4_000, gzipBytes: 1_728 };
  const metrics = computeBuildMetrics(manifest, sizes, engine);
  const limits = { ...roomyLimits, engineJsGzipBytes: 3_072 };

  it('has no engine row when the engine was not measured', () => {
    const result = evaluateBudget(computeBuildMetrics(manifest, sizes), null, roomyLimits);
    expect(result.checks.some((c) => c.id === 'engineJsGzipBytes')).toBe(false);
  });

  it('passes at the limit and reports exact bytes, not rounded KB', () => {
    const atLimit = computeBuildMetrics(manifest, sizes, { rawBytes: 9_000, gzipBytes: 3_072 });
    expect(evaluateBudget(atLimit, null, limits).ok).toBe(true);
    expect(formatBudgetReport(evaluateBudget(metrics, null, limits))).toContain(
      'geçti   Yetenek profili motoru JS (gzip): 1728 bayt, sınır 3072 bayt, kalan pay 1344 bayt',
    );
  });

  it('fails when the engine is one byte over the limit', () => {
    const over = computeBuildMetrics(manifest, sizes, { rawBytes: 9_000, gzipBytes: 3_073 });
    const result = evaluateBudget(over, null, limits);
    expect(result.ok).toBe(false);
    expect(result.violations).toEqual([
      'engineJsGzipBytes: Yetenek profili motoru JS (gzip) 3073 bayt, sınır 3072 bayt',
    ]);
  });

  it('fails when the engine limit is missing from the budget file', () => {
    const result = evaluateBudget(metrics, null, roomyLimits);
    expect(result.ok).toBe(false);
    expect(result.violations[0]).toContain('engineJsGzipBytes: sınır dosyada yok');
  });

  it('measures the real engine and it fits the limit in scripts/size-budget.json', async () => {
    const measured = await measureEngine(ROOT);
    const limit = readBudgetFile(BUDGET_FILE).limits.engineJsGzipBytes;
    expect(limit).toBe(3_072);
    expect(measured.gzipBytes).toBeGreaterThan(500);
    expect(measured.gzipBytes).toBeLessThanOrEqual(3_072);
    expect(measured.rawBytes).toBeGreaterThan(measured.gzipBytes);
  });
});

describe('transferWidths', () => {
  it('measures real transfer at 360 px and 1280 px by default', () => {
    expect(transferWidths(undefined)).toEqual([360, 1280]);
  });

  it('accepts one width or a comma-separated list', () => {
    expect(transferWidths('390')).toEqual([390]);
    expect(transferWidths('360,1280')).toEqual([360, 1280]);
  });

  it('rejects a width that is not a positive whole number', () => {
    expect(() => transferWidths('wide')).toThrow();
    expect(() => transferWidths('0')).toThrow();
  });
});

describe('scripts/size-budget.json', () => {
  it('keeps the phone first-open value measured before the wide chunk split', () => {
    const budget = readBudgetFile(BUDGET_FILE);
    const before = budget.phoneBefore;
    expect(before?.commit).toMatch(/^[0-9a-f]{7,40}$/);
    for (const key of [
      'phoneInitialJsGzipBytes',
      'phoneInitialCssGzipBytes',
      'phoneInitialAllGzipBytes',
    ] as const) {
      expect(Number.isInteger(before?.[key]) && (before?.[key] ?? 0) > 0).toBe(true);
    }
  });

  it('holds every limit with a date, the architect rule and the approval', () => {
    const budget = readBudgetFile(BUDGET_FILE);
    expect(budget.rule).toBe('Sınırı yalnız sistem mimarı yükseltir.');
    expect(budget.status).toBe('Onaylandı. Mimar kararı, 1 Aralık 2026 Salı (AJA-5142).');
    expect(budget.date).toBe('2026-12-01');
    expect(budget.limits.totalJsGzipBytes).toBe(750_000);
    expect(budget.limits.totalAllGzipBytes).toBe(923_000);
    expect(Object.keys(budget.limits).sort()).toEqual([
      'engineJsGzipBytes',
      'initialAllGzipBytes',
      'initialCssGzipBytes',
      'initialJsGzipBytes',
      'initialTransferBytes',
      'singleCssGzipBytes',
      'singleJsGzipBytes',
      'totalAllGzipBytes',
      'totalJsGzipBytes',
      'wideCssGzipBytes',
      'wideJsGzipBytes',
    ]);
    for (const value of Object.values(budget.limits)) {
      expect(Number.isInteger(value) && value > 0).toBe(true);
    }
  });
});

// AJA-4012, architect decision AJA-3821: the wide chunk limits are 1500 bytes JS and 1200 bytes CSS.
// The engine limit stays 3072 bytes.
describe('wide chunk limits in scripts/size-budget.json (AJA-4012)', () => {
  const budget = readBudgetFile(BUDGET_FILE);
  // Wide chunk = wide.js + motion.js (JS) and wide.css (CSS), see shellManifest.
  const wideSizes = (js: number, css: number) => ({
    ...shellSizes,
    'assets/motion.js': { rawBytes: 1_000, gzipBytes: 500 },
    'assets/wide.js': { rawBytes: 4_000, gzipBytes: js - 500 },
    'assets/wide.css': { rawBytes: 3_000, gzipBytes: css },
  });
  const limits = {
    ...roomyLimits,
    wideJsGzipBytes: budget.limits.wideJsGzipBytes ?? 0,
    wideCssGzipBytes: budget.limits.wideCssGzipBytes ?? 0,
  };

  it('holds the architect values and keeps the engine limit', () => {
    expect(budget.limits.wideJsGzipBytes).toBe(1_500);
    expect(budget.limits.wideCssGzipBytes).toBe(1_200);
    expect(budget.limits.engineJsGzipBytes).toBe(3_072);
  });

  it('enforces both rows and no longer reports them as pending', () => {
    const result = evaluateBudget(
      computeBuildMetrics(shellManifest, wideSizes(1_500, 1_200)),
      null,
      limits,
    );
    const rows = result.checks.filter((c) => c.id.startsWith('wide'));
    expect(rows.map((c) => [c.id, c.limitBytes, c.pending, c.ok])).toEqual([
      ['wideJsGzipBytes', 1_500, false, true],
      ['wideCssGzipBytes', 1_200, false, true],
    ]);
    const report = formatBudgetReport(result);
    expect(report).not.toContain('sınır önerisi bekliyor');
    // Small limits: the report writes exact bytes, rounding to KB would hide a few bytes.
    expect(report).toContain(
      'geçti   Geniş parça JS: 1500 bayt, sınır 1500 bayt, kalan pay 0 bayt',
    );
    expect(report).toContain(
      'geçti   Geniş parça CSS: 1200 bayt, sınır 1200 bayt, kalan pay 0 bayt',
    );
  });

  it('fails when the wide JS chunk is one byte over the limit', () => {
    const result = evaluateBudget(
      computeBuildMetrics(shellManifest, wideSizes(1_501, 1_200)),
      null,
      limits,
    );
    expect(result.ok).toBe(false);
    expect(result.violations).toEqual([
      'wideJsGzipBytes: Geniş parça JS 1501 bayt, sınır 1500 bayt',
    ]);
  });

  it('fails when the wide CSS chunk is one byte over the limit', () => {
    const result = evaluateBudget(
      computeBuildMetrics(shellManifest, wideSizes(1_500, 1_201)),
      null,
      limits,
    );
    expect(result.ok).toBe(false);
    expect(result.violations).toEqual([
      'wideCssGzipBytes: Geniş parça CSS 1201 bayt, sınır 1200 bayt',
    ]);
  });
});

describe('evaluatePageOpen (AJA-3891)', () => {
  it('passes when the page rendered and no script error was thrown', () => {
    expect(evaluatePageOpen({ path: '/', pageErrors: [], rootChildren: 1 })).toEqual({
      ok: true,
      problems: [],
    });
  });

  it('fails when a script error was thrown', () => {
    const result = evaluatePageOpen({
      path: '/',
      pageErrors: ['E is not a function'],
      rootChildren: 1,
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('E is not a function');
  });

  it('fails when the page stays blank', () => {
    const result = evaluatePageOpen({ path: '/', pageErrors: [], rootChildren: 0 });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('boş');
  });
});

describe('initial-load.mjs --check (static part)', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  function fakeBuild(): { out: string; limits: (bytes: number, engine?: number) => string } {
    dir = mkdtempSync(join(tmpdir(), 'size-budget-'));
    const out = join(dir, 'dist');
    mkdirSync(join(out, '.vite'), { recursive: true });
    mkdirSync(join(out, 'assets'), { recursive: true });
    writeFileSync(
      join(out, 'index.html'),
      '<!doctype html><script type="module" src="/panel/assets/index.js"></script>',
    );
    writeFileSync(join(out, 'assets', 'index.js'), 'console.log("x");'.repeat(400));
    writeFileSync(join(out, 'assets', 'index.css'), 'body{margin:0}'.repeat(50));
    writeFileSync(
      join(out, '.vite', 'manifest.json'),
      JSON.stringify({
        'index.html': { file: 'assets/index.js', isEntry: true, css: ['assets/index.css'] },
      }),
    );
    const limits = (bytes: number, engine = bytes) => {
      const path = join(dir, `limits-${bytes}-${engine}.json`);
      const value = Math.max(1, bytes);
      writeFileSync(
        path,
        JSON.stringify({
          rule: 'Sınırı yalnız sistem mimarı yükseltir.',
          date: '2026-11-27',
          limits: {
            initialJsGzipBytes: value,
            initialCssGzipBytes: value,
            initialAllGzipBytes: value,
            singleJsGzipBytes: value,
            singleCssGzipBytes: value,
            totalJsGzipBytes: value,
            totalAllGzipBytes: value,
            initialTransferBytes: value,
            engineJsGzipBytes: Math.max(1, engine),
          },
        }),
      );
      return path;
    };
    return { out, limits };
  }

  function run(out: string, limits: string) {
    return spawnSync(
      process.execPath,
      [SCRIPT, '--check', '--static-only', '--out', out, '--limits', limits],
      { cwd: ROOT, encoding: 'utf8' },
    );
  }

  it('reads real gzip sizes from the build folder', () => {
    const { out } = fakeBuild();
    const read = readBuildSizes(out);
    const js = readFileSync(join(out, 'assets', 'index.js'));
    expect(read['assets/index.js']).toEqual({
      rawBytes: js.length,
      gzipBytes: gzipSync(js, { level: 9 }).length,
    });
    expect(read['index.html']).toBeDefined();
    expect(read['.vite/manifest.json']).toBeUndefined();
  });

  it('exits with 0 when the build is within the limits', () => {
    const { out, limits } = fakeBuild();
    const result = run(out, limits(1_000_000));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Sınır içinde');
  });

  it('exits with 1 when a limit is exceeded', () => {
    const { out, limits } = fakeBuild();
    const result = run(out, limits(10));
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain('Sınır aşıldı');
  });

  // AJA-4012: a build with a wide chunk between 1000 and 1500 bytes gzip. The real budget file
  // passes it; the same file with the wide JS limit lowered to 1000 bytes fails it.
  function wideBuild(): { out: string; budget: (wideJs?: number) => string } {
    const { out } = fakeBuild();
    // Text that compresses poorly, cut to a gzip size between 1100 and 1400 bytes.
    let wide = '';
    for (let i = 0; gzipSync(wide, { level: 9 }).length < 1_250; i += 1) {
      wide += `w${((i * 2_654_435_761) >>> 0).toString(36)};`;
    }
    writeFileSync(join(out, 'assets', 'wide.js'), wide);
    writeFileSync(join(out, 'assets', 'wide.css'), '.w{margin:0}');
    writeFileSync(
      join(out, '.vite', 'manifest.json'),
      JSON.stringify({
        'index.html': {
          file: 'assets/index.js',
          isEntry: true,
          css: ['assets/index.css'],
          dynamicImports: ['src/shell/wide/index.ts'],
        },
        'src/shell/wide/index.ts': {
          file: 'assets/wide.js',
          isDynamicEntry: true,
          css: ['assets/wide.css'],
        },
      }),
    );
    const real = readBudgetFile(BUDGET_FILE);
    const budget = (wideJs = real.limits.wideJsGzipBytes) => {
      const path = join(dir, `budget-wide-${wideJs}.json`);
      writeFileSync(
        path,
        JSON.stringify({ ...real, limits: { ...real.limits, wideJsGzipBytes: wideJs } }),
      );
      return path;
    };
    return { out, budget };
  }

  it('exits with 0 with the wide limits of scripts/size-budget.json', () => {
    const { out, budget } = wideBuild();
    const result = run(out, budget());
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('sınır önerisi bekliyor');
    expect(result.stdout).toMatch(/geçti {3}Geniş parça JS: \d+ bayt, sınır 1500 bayt/);
    expect(result.stdout).toMatch(/geçti {3}Geniş parça CSS: \d+ bayt, sınır 1200 bayt/);
  });

  it('exits with 1 when the wide JS limit is lowered to 1000 bytes', () => {
    const { out, budget } = wideBuild();
    const result = run(out, budget(1_000));
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/wideJsGzipBytes: Geniş parça JS \d+ bayt, sınır 1000 bayt/);
  });

  // AJA-3826: the gate bundles the real engine. Only the engine limit differs between the two runs.
  it('exits with 0 when the engine limit is 3072 bytes', () => {
    const { out, limits } = fakeBuild();
    const result = run(out, limits(1_000_000, 3_072));
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(
      /geçti {3}Yetenek profili motoru JS \(gzip\): \d+ bayt, sınır 3072 bayt/,
    );
  });

  it('exits with 1 when the engine limit is lowered to 1000 bytes', () => {
    const { out, limits } = fakeBuild();
    const result = run(out, limits(1_000_000, 1_000));
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(
      /engineJsGzipBytes: Yetenek profili motoru JS \(gzip\) \d+ bayt, sınır 1000 bayt/,
    );
  });
});

// CW-P25: the reduced-data profile is measured on its own and keeps the same limit.
describe('reduced-data profile (CW-P25)', () => {
  const metrics = computeBuildMetrics(manifest, sizes);
  const limits = {
    initialJsGzipBytes: 60_000,
    initialCssGzipBytes: 2_000,
    initialAllGzipBytes: 100_000,
    singleJsGzipBytes: 50_000,
    singleCssGzipBytes: 2_000,
    totalJsGzipBytes: 80_000,
    totalAllGzipBytes: 120_000,
    initialTransferBytes: 100_000,
  };

  it('measures a reduced-data profile at the phone width next to the normal profile', () => {
    const reduced = TRANSFER_PROFILES.find((p) => p.id === 'reducedData');
    expect(reduced).toBeDefined();
    expect(reduced?.saveData).toBe(true);
    expect(reduced?.widths).toEqual([360]);
    expect(TRANSFER_PROFILES.find((p) => p.id === 'standard')?.saveData).toBe(false);
  });

  it('labels the reduced-data transfer on its own row', () => {
    expect(transferKey('/', 360, 'standard')).toBe('/ @ 360 px');
    expect(transferKey('/', 360, 'reducedData')).toBe('/ @ 360 px, düşük veri');
  });

  it('holds the reduced-data transfer to the same limit, not a raised one', () => {
    const result = evaluateBudget(metrics, { '/ @ 360 px, düşük veri': 100_001 }, limits);
    expect(result.ok).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]).toContain('initialTransferBytes');
    expect(result.violations[0]).toContain('düşük veri');
  });

  it('fails when the reduced-data profile transfers more than the normal profile', () => {
    const result = evaluateBudget(
      metrics,
      { '/ @ 360 px': 80_000, '/ @ 360 px, düşük veri': 80_001 },
      limits,
    );
    expect(result.ok).toBe(false);
    expect(result.violations.join('\n')).toContain('düşük veri');
  });

  it('lists every font file other than Outfit requested in reduced-data mode', () => {
    expect(
      reducedDataFontProblems([
        '/panel/assets/outfit-latin-wght-normal-AbC.woff2',
        '/panel/assets/jetbrains-mono-cyrillic-400-normal-XyZ.woff2',
        '/panel/assets/index-1.js',
      ]),
    ).toEqual([
      'Düşük veri kipinde Outfit dışı yazı tipi indi: jetbrains-mono-cyrillic-400-normal-XyZ.woff2',
    ]);
  });
});
