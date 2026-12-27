/**
 * Bundle size budget (AJA-1570). Rules: docs/standards/headless-frontend-standartlari.md, section 14.
 * - BY-1: initial load, the largest single chunk and the total are measured separately;
 *   raw, compressed (gzip) and real network transfer are measured separately.
 * - BY-2: a shared file is counted once; when a limit is exceeded the gate fails.
 * - BY-3: the limits live in scripts/size-budget.json. Only the project owner raises them.
 * - Wide-screen chunk (AJA-3670, design AJA-3605 section 7): the app loads the shell lazily and the
 *   shell loads `src/shell/wide/` lazily only on a wide screen. The gate reports phone first open
 *   (entry + shell) with the value measured before the split, and the wide chunk on its own rows.
 *   Wide limits are optional: until the architect writes them, the rows are reported, not enforced.
 *   The architect wrote them on 30 November 2026 (AJA-3821, AJA-4012): 1500 bytes JS, 1200 bytes CSS.
 *   Like the engine row, the wide rows are reported in exact bytes.
 * - Capability profile engine (AJA-3826, architect decision AJA-3821): `src/adaptive/` is bundled on
 *   its own and compared with `engineJsGzipBytes` (3072 bytes). The engine has no chunk of its own in
 *   the app build, so the manifest cannot give its size. This row is reported in exact bytes.
 * Unit: bytes. In reports 1 KB = 1,000 bytes (project standard).
 *
 * The browser part (real transfer) is in scripts/initial-load.mjs. This module has no browser code,
 * so the unit tests run without a browser.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

export const BYTES_PER_KB = 1000;
export const LIMIT_RULE = 'Sınırı yalnız sistem mimarı yükseltir.';

/** Every limit the gate checks. A missing limit is a violation, so a typo cannot switch a check off. */
export const LIMIT_KEYS = [
  'initialJsGzipBytes',
  'initialCssGzipBytes',
  'initialAllGzipBytes',
  'singleJsGzipBytes',
  'singleCssGzipBytes',
  'totalJsGzipBytes',
  'totalAllGzipBytes',
  'initialTransferBytes',
  'engineJsGzipBytes',
];

/** Entry of the capability profile engine (AJA-3666). The gate bundles it on its own. */
export const ENGINE_ENTRY = 'src/adaptive/index.ts';

/** Manifest keys of the lazily loaded shell and of the wide-screen chunk (AJA-3667). */
export const SHELL_ENTRY = 'src/shell/index.ts';
export const WIDE_ENTRY = 'src/shell/wide/index.ts';

/**
 * Wide-screen limits: enforced only when present in the budget file. The architect set them on
 * 30 November 2026 (AJA-3821) and they are in scripts/size-budget.json since PR #69 (AJA-4012):
 * 1500 bytes JS, 1200 bytes CSS.
 */
export const OPTIONAL_LIMIT_KEYS = ['wideJsGzipBytes', 'wideCssGzipBytes'];

/** Limits reported in exact bytes instead of KB: they are small (AJA-3826, AJA-4012). */
export const EXACT_LIMIT_KEYS = ['engineJsGzipBytes', 'wideJsGzipBytes', 'wideCssGzipBytes'];

/** Real transfer is measured at a phone width and a desktop width (design section 7.6). */
export const DEFAULT_TRANSFER_WIDTHS = [360, 1280];

/**
 * Transfer profiles (CW-P25). The reduced-data profile turns Save-Data on and is measured at the
 * phone width on its own row. It keeps the same `initialTransferBytes` limit; it is never raised.
 * `widths: null` means the widths given on the command line.
 */
export const TRANSFER_PROFILES = [
  { id: 'standard', label: '', saveData: false, widths: null },
  { id: 'reducedData', label: 'düşük veri', saveData: true, widths: [360] },
];

const REDUCED_SUFFIX = ', düşük veri';

/**
 * Row key of one real transfer measurement.
 * @param {string} path @param {number} width @param {string} profileId
 */
export function transferKey(path, width, profileId) {
  const key = `${path} @ ${width} px`;
  return profileId === 'reducedData' ? `${key}${REDUCED_SUFFIX}` : key;
}

/**
 * Font files other than Outfit requested in reduced-data mode. Only Outfit may download there.
 * @param {readonly string[]} urls request URLs or paths
 */
export function reducedDataFontProblems(urls) {
  return urls
    .map((url) => url.split(/[?#]/)[0]?.split('/').pop() ?? '')
    .filter((name) => /\.(woff2?|ttf|otf)$/i.test(name) && !/^outfit-/i.test(name))
    .map((name) => `Düşük veri kipinde Outfit dışı yazı tipi indi: ${name}`);
}

/** @param {number} bytes */
export function kb(bytes) {
  return `${(bytes / BYTES_PER_KB).toFixed(1)} KB`;
}

/** Exact bytes for a check marked `exact`, KB otherwise. @param {{ exact: boolean }} check @param {number} bytes */
function amount(check, bytes) {
  return check.exact ? `${bytes} bayt` : kb(bytes);
}

/** Signed difference, for example `-5.0 KB` or `+0.3 KB`. @param {number} bytes */
function signedKb(bytes) {
  return `${bytes > 0 ? '+' : bytes < 0 ? '-' : ''}${kb(Math.abs(bytes))}`;
}

/**
 * Screen widths for the real transfer measurement. `undefined` gives the default widths.
 * @param {string | undefined} value one width or a comma-separated list, for example `360,1280`
 * @returns {number[]}
 */
export function transferWidths(value) {
  if (value === undefined) return [...DEFAULT_TRANSFER_WIDTHS];
  return value.split(',').map((part) => {
    const width = Number(part.trim());
    if (!Number.isInteger(width) || width <= 0)
      throw new Error(`Genişlik pozitif tam sayı olmalı: "${part}".`);
    return width;
  });
}

/**
 * Reads the budget file and checks its shape.
 * @param {string} path
 * @returns {{ rule: string; date: string; status?: string; limits: Record<string, number>; phoneBefore?: { commit: string; phoneInitialJsGzipBytes: number; phoneInitialCssGzipBytes: number; phoneInitialAllGzipBytes: number } }}
 */
export function readBudgetFile(path) {
  const budget = JSON.parse(readFileSync(path, 'utf8'));
  if (budget.rule !== LIMIT_RULE) throw new Error(`${path}: "rule" alanı "${LIMIT_RULE}" olmalı.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(budget.date)))
    throw new Error(`${path}: "date" alanı YYYY-AA-GG biçiminde olmalı.`);
  if (typeof budget.limits !== 'object' || budget.limits === null)
    throw new Error(`${path}: "limits" alanı yok.`);
  return budget;
}

/**
 * Raw and gzip (level 9) size of every file in the build folder. `.vite/` (the manifest) is skipped:
 * the browser never downloads it.
 * @param {string} outDir
 * @returns {Record<string, { rawBytes: number; gzipBytes: number }>}
 */
export function readBuildSizes(outDir) {
  /** @type {Record<string, { rawBytes: number; gzipBytes: number }>} */
  const sizes = {};
  for (const entry of readdirSync(outDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const name = relative(outDir, join(entry.parentPath, entry.name)).split(sep).join('/');
    if (name.startsWith('.vite/')) continue;
    const data = readFileSync(join(outDir, name));
    sizes[name] = { rawBytes: data.length, gzipBytes: gzipSync(data, { level: 9 }).length };
  }
  return sizes;
}

/**
 * Size of the capability profile engine: `src/adaptive/index.ts` bundled alone and minified, with
 * React left outside (the app already has it). Gzip level 9, the same as `readBuildSizes`.
 * Nothing is written to disk. Vite is loaded here, so the pure functions need no build tool.
 * @param {string} root project folder
 * @returns {Promise<{ rawBytes: number; gzipBytes: number }>}
 */
export async function measureEngine(root) {
  const { build } = await import('vite');
  const result = await build({
    configFile: false,
    root,
    logLevel: 'silent',
    publicDir: false,
    resolve: { alias: { '@': resolve(root, 'src') } },
    build: {
      write: false,
      // Same minifier as the app build. Library mode keeps white space, so it is not used here.
      minify: true,
      rolldownOptions: {
        input: resolve(root, ENGINE_ENTRY),
        external: [/^react(\/|$)/],
        preserveEntrySignatures: 'strict',
      },
    },
  });
  let rawBytes = 0;
  let gzipBytes = 0;
  for (const { output } of Array.isArray(result) ? result : [result]) {
    for (const file of output) {
      if (file.type !== 'chunk') continue;
      const data = Buffer.from(file.code, 'utf8');
      rawBytes += data.length;
      gzipBytes += gzipSync(data, { level: 9 }).length;
    }
  }
  if (rawBytes === 0) throw new Error(`Motor ölçülemedi: ${ENGINE_ENTRY} boş çıktı verdi.`);
  return { rawBytes, gzipBytes };
}

/**
 * Files the given chunks load before any lazy `import()`: the chunks, static imports (recursive),
 * their CSS and assets. Each file is collected once.
 * @param {Record<string, { file?: string; isEntry?: boolean; imports?: string[]; css?: string[]; assets?: string[] }>} manifest
 * @param {string[]} keys
 */
function staticFiles(manifest, keys) {
  const queue = [...keys];
  const seen = new Set();
  /** @type {Set<string>} */
  const files = new Set();
  while (queue.length > 0) {
    const key = /** @type {string} */ (queue.shift());
    if (seen.has(key)) continue;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk) continue;
    if (chunk.file) files.add(chunk.file);
    for (const file of [...(chunk.css ?? []), ...(chunk.assets ?? [])]) files.add(file);
    queue.push(...(chunk.imports ?? []));
  }
  return files;
}

/** @param {Record<string, { isEntry?: boolean }>} manifest */
const entryKeys = (manifest) =>
  Object.keys(manifest).filter((key) => manifest[key]?.isEntry === true);

/**
 * @param {Iterable<string>} files
 * @param {Record<string, { rawBytes: number; gzipBytes: number }>} sizes
 * @param {(file: string) => boolean} match
 */
function sum(files, sizes, match) {
  let rawBytes = 0;
  let gzipBytes = 0;
  for (const file of new Set(files)) {
    const size = sizes[file];
    if (!size || !match(file)) continue;
    rawBytes += size.rawBytes;
    gzipBytes += size.gzipBytes;
  }
  return { rawBytes, gzipBytes };
}

/**
 * @param {Record<string, { rawBytes: number; gzipBytes: number }>} sizes
 * @param {string} extension
 */
function largest(sizes, extension) {
  let best = { file: '', rawBytes: 0, gzipBytes: 0 };
  for (const [file, size] of Object.entries(sizes)) {
    if (file.endsWith(extension) && size.gzipBytes > best.gzipBytes) best = { file, ...size };
  }
  return best;
}

const isJs = (/** @type {string} */ f) => f.endsWith('.js');
const isCss = (/** @type {string} */ f) => f.endsWith('.css');
const any = () => true;

/**
 * Build metrics from the Vite manifest and file sizes. Shared files are counted once.
 * The initial load includes `index.html`. Fonts listed by the entry CSS are counted in full here;
 * the browser downloads only the subsets it needs, so the real transfer is measured separately.
 * @param {Record<string, { file?: string; isEntry?: boolean; imports?: string[]; css?: string[]; assets?: string[] }>} manifest
 * @param {Record<string, { rawBytes: number; gzipBytes: number }>} sizes
 * @param {{ rawBytes: number; gzipBytes: number } | null} [engine] result of `measureEngine`
 */
export function computeBuildMetrics(manifest, sizes, engine = null) {
  const entries = entryKeys(manifest);
  const files = [...staticFiles(manifest, entries)];
  if (sizes['index.html']) files.unshift('index.html');
  const all = Object.keys(sizes);

  // Phone first open: entry + lazily loaded shell. Without a shell chunk it equals the initial load.
  const phoneFiles = manifest[SHELL_ENTRY]
    ? [...new Set([...files, ...staticFiles(manifest, [SHELL_ENTRY])])]
    : files;
  // Wide chunk: what the wide entry needs beyond the phone files. A shared file is counted once.
  const phoneSet = new Set(phoneFiles);
  const wideFiles = manifest[WIDE_ENTRY]
    ? [...staticFiles(manifest, [WIDE_ENTRY])].filter((file) => !phoneSet.has(file))
    : null;

  return {
    engine,
    phone: {
      files: phoneFiles,
      js: sum(phoneFiles, sizes, isJs),
      css: sum(phoneFiles, sizes, isCss),
      all: sum(phoneFiles, sizes, any),
    },
    wide: wideFiles && {
      files: wideFiles,
      js: sum(wideFiles, sizes, isJs),
      css: sum(wideFiles, sizes, isCss),
    },
    initial: {
      files,
      js: sum(files, sizes, isJs),
      css: sum(files, sizes, isCss),
      all: sum(files, sizes, any),
    },
    single: { js: largest(sizes, '.js'), css: largest(sizes, '.css') },
    total: { js: sum(all, sizes, isJs), css: sum(all, sizes, isCss), all: sum(all, sizes, any) },
  };
}

/**
 * Compares the metrics with the limits. `transfer` maps a measured path and width to the bytes the
 * browser really transferred (or is null when the browser part did not run). `before` is the phone
 * first-open value measured before the wide chunk split; it is reported, not enforced.
 * @param {ReturnType<typeof computeBuildMetrics>} metrics
 * @param {Record<string, number> | null} transfer
 * @param {Record<string, number>} limits
 * @param {{ commit: string; phoneInitialJsGzipBytes: number; phoneInitialCssGzipBytes: number; phoneInitialAllGzipBytes: number } | null} [before]
 */
export function evaluateBudget(metrics, transfer, limits, before = null) {
  const checks = [
    ['initialJsGzipBytes', 'İlk açılış JS (gzip)', metrics.initial.js.gzipBytes],
    ['initialCssGzipBytes', 'İlk açılış CSS (gzip)', metrics.initial.css.gzipBytes],
    ['initialAllGzipBytes', 'İlk açılış tüm dosyalar (gzip)', metrics.initial.all.gzipBytes],
    [
      'singleJsGzipBytes',
      `En büyük JS parçası, ${metrics.single.js.file || '-'} (gzip)`,
      metrics.single.js.gzipBytes,
    ],
    [
      'singleCssGzipBytes',
      `En büyük CSS parçası, ${metrics.single.css.file || '-'} (gzip)`,
      metrics.single.css.gzipBytes,
    ],
    ['totalJsGzipBytes', 'Toplam JS (gzip)', metrics.total.js.gzipBytes],
    ['totalAllGzipBytes', 'Toplam tüm dosyalar (gzip)', metrics.total.all.gzipBytes],
    ...(metrics.wide
      ? [
          ['wideJsGzipBytes', 'Geniş parça JS', metrics.wide.js.gzipBytes],
          ['wideCssGzipBytes', 'Geniş parça CSS', metrics.wide.css.gzipBytes],
        ]
      : []),
    ...Object.entries(transfer ?? {}).map(([path, bytes]) => [
      'initialTransferBytes',
      `Gerçek aktarım, ${path}`,
      bytes,
    ]),
    ...(metrics.engine
      ? [['engineJsGzipBytes', 'Yetenek profili motoru JS (gzip)', metrics.engine.gzipBytes]]
      : []),
  ].map(([id, label, actual]) => {
    const limit = limits[/** @type {string} */ (id)];
    const known = Number.isInteger(limit) && /** @type {number} */ (limit) > 0;
    // An optional limit that is not written yet is pending, not missing.
    const pending =
      !known && !(id in limits) && OPTIONAL_LIMIT_KEYS.includes(/** @type {string} */ (id));
    return {
      id: /** @type {string} */ (id),
      label: /** @type {string} */ (label),
      actualBytes: /** @type {number} */ (actual),
      limitBytes: known ? /** @type {number} */ (limit) : null,
      pending,
      // The engine and wide limits are small: rounding to KB would hide a difference of a few bytes.
      exact: EXACT_LIMIT_KEYS.includes(/** @type {string} */ (id)),
      ok: pending || (known && /** @type {number} */ (actual) <= /** @type {number} */ (limit)),
    };
  });

  const phone = [
    ['Telefon ilk açılışı JS (gzip)', before?.phoneInitialJsGzipBytes, metrics.phone.js.gzipBytes],
    [
      'Telefon ilk açılışı CSS (gzip)',
      before?.phoneInitialCssGzipBytes,
      metrics.phone.css.gzipBytes,
    ],
    [
      'Telefon ilk açılışı tüm dosyalar (gzip)',
      before?.phoneInitialAllGzipBytes,
      metrics.phone.all.gzipBytes,
    ],
  ].map(([label, beforeBytes, actual]) => ({
    label: /** @type {string} */ (label),
    beforeBytes: typeof beforeBytes === 'number' ? beforeBytes : null,
    actualBytes: /** @type {number} */ (actual),
  }));

  const violations = checks
    .filter((check) => !check.ok)
    .map((check) =>
      check.limitBytes === null
        ? `${check.id}: sınır dosyada yok (${check.label})`
        : `${check.id}: ${check.label} ${amount(check, check.actualBytes)}, sınır ${amount(check, check.limitBytes)}`,
    );
  // The reduced-data profile must not transfer more than the normal profile at the same width.
  for (const [key, bytes] of Object.entries(transfer ?? {})) {
    if (!key.endsWith(REDUCED_SUFFIX)) continue;
    const normal = transfer?.[key.slice(0, -REDUCED_SUFFIX.length)];
    if (typeof normal === 'number' && bytes > normal) {
      violations.push(
        `Gerçek aktarım, ${key} ${kb(bytes)}: normal profilden (${kb(normal)}) büyük olamaz`,
      );
    }
  }
  return {
    ok: violations.length === 0,
    checks,
    violations,
    phone,
    beforeCommit: before?.commit ?? null,
  };
}

/**
 * Did the page open? The browser part of the gate reports script errors and the rendered root (AJA-3891).
 * A blank page transfers the same bytes as a working one, so the size limits alone do not catch it.
 * @param {{ path: string, pageErrors: string[], rootChildren: number }} page
 */
export function evaluatePageOpen({ path, pageErrors, rootChildren }) {
  const problems = pageErrors.map((message) => `${path}: betik hatası: ${message}`);
  if (rootChildren === 0) problems.push(`${path}: sayfa boş kaldı (#root içinde öğe yok)`);
  return { ok: problems.length === 0, problems };
}

/**
 * Report lines: measured value, limit and remaining room for each check (BY-6).
 * @param {ReturnType<typeof evaluateBudget>} result
 */
export function formatBudgetReport(result) {
  const lines = ['\n== Boyut sınırı (1 KB = 1.000 bayt) =='];
  for (const check of result.checks) {
    if (check.pending) {
      lines.push(`bilgi   ${check.label}: ${kb(check.actualBytes)}, sınır önerisi bekliyor`);
      continue;
    }
    const limit = check.limitBytes === null ? 'yok' : amount(check, check.limitBytes);
    const room =
      check.limitBytes === null ? '-' : amount(check, check.limitBytes - check.actualBytes);
    lines.push(
      `${check.ok ? 'geçti ' : 'AŞILDI'}  ${check.label}: ${amount(check, check.actualBytes)}, sınır ${limit}, kalan pay ${room}`,
    );
  }
  lines.push(
    `\n== Telefon ilk açılışı (giriş ve kabuk, geniş parça hariç; önceki ölçüm ${result.beforeCommit ?? 'yok'}) ==`,
  );
  for (const row of result.phone) {
    lines.push(
      row.beforeBytes === null
        ? `${row.label}: önceki yok, yeni ${kb(row.actualBytes)}`
        : `${row.label}: önceki ${kb(row.beforeBytes)}, yeni ${kb(row.actualBytes)}, fark ${signedKb(row.actualBytes - row.beforeBytes)}`,
    );
  }
  lines.push(
    result.ok
      ? 'Sınır içinde.'
      : `Sınır aşıldı:\n- ${result.violations.join('\n- ')}\n${LIMIT_RULE} Önce kodu küçültün.`,
  );
  return lines.join('\n');
}
