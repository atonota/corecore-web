/**
 * Build manifest classifier (AJA-3669, design document AJA-3605 section 6).
 *
 * Reads the Vite build manifest (`.vite/manifest.json`) and finds the files only the
 * wide-screen chunk needs. The answer comes from the import graph, never from file names.
 * A file another chunk also imports statically is shared; a phone may request it.
 *
 * The network test compares real requests against this list:
 * - the compact layout must not request or preload any wide file,
 * - the wide layout must request each wide entry file exactly once.
 *
 * This module is used by tests only. The app never imports it.
 */

/** The wide chunk's single entry (design document section 3). */
export const WIDE_CHUNK_KEY = 'src/shell/wide/index.ts';

export interface ViteManifestChunk {
  file: string;
  src?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
  assets?: string[];
}

export type ViteManifest = Record<string, ViteManifestChunk>;

export interface WideChunkClassification {
  /** JS and CSS of the wide entry itself. The wide layout requests each once. */
  wideEntryFiles: string[];
  /** Every file only the wide chunk needs: JS, CSS and assets. */
  wideFiles: string[];
  /** Every file named in the manifest. */
  knownFiles: string[];
}

export interface DeliveryObservation {
  /** Asset paths the browser requested, for example `assets/x.js`. Repeats count. */
  requested: readonly string[];
  /** Asset paths in `modulepreload`, `preload` and `prefetch` links. */
  preloaded: readonly string[];
}

export interface DeliveryResult {
  ok: boolean;
  violations: string[];
}

function ownFiles(chunk: ViteManifestChunk): string[] {
  return [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])].filter(Boolean);
}

/** Keys reachable through static imports, starting from `start`. */
function staticKeys(manifest: ViteManifest, start: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...start];
  while (queue.length > 0) {
    const key = queue.shift() as string;
    if (seen.has(key) || !manifest[key]) continue;
    seen.add(key);
    queue.push(...(manifest[key].imports ?? []));
  }
  return seen;
}

function filesOf(manifest: ViteManifest, keys: Iterable<string>): Set<string> {
  const files = new Set<string>();
  for (const key of keys) {
    const chunk = manifest[key];
    if (chunk) for (const f of ownFiles(chunk)) files.add(f);
  }
  return files;
}

const sorted = (values: Iterable<string>) => Array.from(new Set(values)).sort();

/**
 * Lists the wide chunk's files. Throws if the build has no wide chunk or another chunk
 * imports it statically. So a network test cannot pass on a build without the chunk.
 */
export function classifyWideChunk(
  manifest: ViteManifest,
  wideKey: string = WIDE_CHUNK_KEY,
): WideChunkClassification {
  const wide = manifest[wideKey];
  if (!wide) {
    throw new Error(`Derleme listesinde geniş parça yok: ${wideKey}`);
  }
  const staticImporters = Object.keys(manifest).filter((k) =>
    (manifest[k]?.imports ?? []).includes(wideKey),
  );
  if (staticImporters.length > 0) {
    throw new Error(`Geniş parçayı durağan olarak alan parça var: ${staticImporters.join(', ')}`);
  }

  const wideKeys = staticKeys(manifest, [wideKey]);
  // Any chunk outside the wide graph may load on a phone. Its static graph is shared.
  const otherStarts = Object.keys(manifest).filter((k) => !wideKeys.has(k));
  const shared = filesOf(manifest, staticKeys(manifest, otherStarts));
  const wideFiles = [...filesOf(manifest, wideKeys)].filter((f) => !shared.has(f));

  return {
    wideEntryFiles: sorted([wide.file, ...(wide.css ?? [])]),
    wideFiles: sorted(wideFiles),
    knownFiles: sorted(filesOf(manifest, Object.keys(manifest))),
  };
}

/**
 * Turns a request URL or path into a manifest path such as `assets/x.js`.
 * Returns null for anything outside `<base>assets/`, for example API calls or other origins.
 * A full URL keeps its origin check to the caller; only the path is read here.
 */
export function normalizeAssetPath(urlOrPath: string, base = '/'): string | null {
  let path = urlOrPath.trim();
  if (/^[a-z]+:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return null;
    }
  }
  path = path.split(/[?#]/)[0] ?? '';
  const prefix = `${base.endsWith('/') ? base : `${base}/`}assets/`;
  if (!path.startsWith(prefix)) return null;
  return path.slice(prefix.length - 'assets/'.length);
}

/** Checks real requests of one layout against the classification. */
export function evaluateDelivery(
  c: WideChunkClassification,
  layout: 'compact' | 'wide',
  observation: DeliveryObservation,
): DeliveryResult {
  const wide = new Set(c.wideFiles);
  const known = new Set(c.knownFiles);
  const violations: string[] = [];

  for (const f of sorted(observation.requested)) {
    if (!known.has(f)) violations.push(`Derleme listesinde olmayan dosya istendi: ${f}`);
  }
  if (layout === 'compact') {
    for (const f of sorted(observation.requested)) {
      if (wide.has(f)) violations.push(`Telefon geniş parça dosyası istedi: ${f}`);
    }
    for (const f of sorted(observation.preloaded)) {
      if (wide.has(f)) violations.push(`Telefon geniş parça dosyasını önceden yükledi: ${f}`);
    }
  } else {
    for (const f of c.wideEntryFiles) {
      const count = observation.requested.filter((r) => r === f).length;
      if (count !== 1) violations.push(`Geniş ekran parça dosyasını ${count} kez istedi: ${f}`);
    }
  }
  return { ok: violations.length === 0, violations };
}
