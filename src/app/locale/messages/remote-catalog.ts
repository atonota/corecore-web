import { validateMessageSyntax } from './format-message';

/**
 * Remote versioned message catalogue loader and ETag cache (CC-P286, CW-P19).
 *
 * The client stores the last verified server bundle per site origin and locale tag, sends its
 * `ETag` via `If-None-Match` on revalidation, invalidates stale versions when a new version or
 * `ETag` arrives, and logs + discards corrupt bundles so the bundled fallback catalogue is used.
 */

export const MESSAGE_CATALOG_METHOD = '/api/method/platform_core.api.shell.get_message_catalog';
const STORAGE_PREFIX = 'corecore.locale.catalog.v1:';
const MAX_ERROR_RECORDS = 50;
export const CATALOG_BROADCAST_CHANNEL = 'corecore.locale.catalog';
export const CATALOG_REVALIDATE_EVENT = 'corecore:catalog-revalidate';

export interface VersionedCatalogBundle {
  readonly locale: string;
  readonly version: string;
  readonly etag?: string | undefined;
  readonly messages: Readonly<Record<string, string>>;
}

export interface CatalogErrorRecord {
  readonly locale: string;
  readonly reason: string;
  readonly key?: string | undefined;
  readonly version?: string | undefined;
  readonly timestamp: number;
}

export interface CatalogRemoteSource {
  readonly siteUrl: string;
  readonly credentials?: RequestCredentials | undefined;
}

const DISALLOWED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function originKey(siteUrl: string): string {
  try {
    return new URL(siteUrl).origin;
  } catch {
    return siteUrl || 'default';
  }
}

function storageKey(siteUrl: string, locale: string): string {
  return `${STORAGE_PREFIX}${originKey(siteUrl)}:${locale}`;
}

function isSameLanguageOrTag(expectedLocale: string, payloadLocale: string): boolean {
  const a = expectedLocale.trim().replace('_', '-').toLowerCase();
  const b = payloadLocale.trim().replace('_', '-').toLowerCase();
  if (a === b) return true;
  const baseA = a.split('-')[0] ?? '';
  const baseB = b.split('-')[0] ?? '';
  return baseA !== '' && baseA === baseB;
}

const memoryBundles = new Map<string, VersionedCatalogBundle>();
const inFlightRequests = new Map<string, Promise<void>>();
const errorRecords: CatalogErrorRecord[] = [];

export function recordCatalogError(entry: Omit<CatalogErrorRecord, 'timestamp'>): void {
  const record: CatalogErrorRecord = { ...entry, timestamp: Date.now() };
  errorRecords.push(record);
  if (errorRecords.length > MAX_ERROR_RECORDS) {
    errorRecords.splice(0, errorRecords.length - MAX_ERROR_RECORDS);
  }
  console.error('[locale-catalog] Invalid message catalog ignored', record);
}

export function getCatalogErrors(): readonly CatalogErrorRecord[] {
  return [...errorRecords];
}

export function clearCatalogErrors(): void {
  errorRecords.length = 0;
}

function readStoredBundle(key: string, expectedLocale: string): VersionedCatalogBundle | undefined {
  const inMemory = memoryBundles.get(key);
  if (inMemory) return inMemory;
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isPlainRecord(parsed) ||
      typeof parsed.locale !== 'string' ||
      typeof parsed.version !== 'string' ||
      !parsed.version.trim() ||
      !isSameLanguageOrTag(expectedLocale, parsed.locale) ||
      !isPlainRecord(parsed.messages)
    ) {
      globalThis.localStorage?.removeItem(key);
      return undefined;
    }
    const cleanMessages: Record<string, string> = {};
    for (const [msgKey, val] of Object.entries(parsed.messages)) {
      if (DISALLOWED_KEYS.has(msgKey)) continue;
      if (typeof val !== 'string' || !validateMessageSyntax(val)) {
        globalThis.localStorage?.removeItem(key);
        return undefined;
      }
      cleanMessages[msgKey] = val;
    }
    const bundle: VersionedCatalogBundle = {
      locale: expectedLocale,
      version: parsed.version,
      ...(typeof parsed.etag === 'string' && parsed.etag ? { etag: parsed.etag } : {}),
      messages: cleanMessages,
    };
    memoryBundles.set(key, bundle);
    return bundle;
  } catch {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      /* Storage access is optional. */
    }
    return undefined;
  }
}

function writeStoredBundle(key: string, bundle: VersionedCatalogBundle): void {
  memoryBundles.set(key, bundle);
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(bundle));
  } catch {
    /* Storage quota or privacy mode does not block in-memory usage. */
  }
}

function removeStoredBundle(key: string): boolean {
  const had = memoryBundles.delete(key);
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    /* Storage access is optional. */
  }
  return had;
}

export function getCachedServerBundle(
  siteUrl: string | undefined,
  locale: string,
): VersionedCatalogBundle | undefined {
  if (!siteUrl) {
    // When no specific site URL is active, return any active memory bundle matching this locale suffix.
    for (const [key, bundle] of memoryBundles.entries()) {
      if (key.endsWith(`:${locale}`)) return bundle;
    }
    return undefined;
  }
  return readStoredBundle(storageKey(siteUrl, locale), locale);
}

export function clearServerBundles(): void {
  memoryBundles.clear();
  inFlightRequests.clear();
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k?.startsWith(STORAGE_PREFIX)) keys.push(k);
    }
    for (const k of keys) storage.removeItem(k);
  } catch {
    /* Storage access is optional. */
  }
}

/**
 * Invalidates the cached bundle when a newer expected version is known before fetching.
 * Preserves the previous ETag solely for conditional GET comparison (`If-None-Match`).
 */
export function invalidateIfVersionChanged(
  siteUrl: string,
  locale: string,
  expectedVersion: string,
  onChange?: () => void,
): string | undefined {
  const key = storageKey(siteUrl, locale);
  const current = readStoredBundle(key, locale);
  if (!current) return undefined;
  if (current.version === expectedVersion) return current.etag;
  const oldEtag = current.etag;
  removeStoredBundle(key);
  onChange?.();
  return oldEtag;
}

function parseServerPayload(
  rawBody: string,
  requestedLocale: string,
  etag: string | undefined,
): { ok: true; bundle: VersionedCatalogBundle } | { ok: false } {
  let decoded: unknown;
  try {
    decoded = JSON.parse(rawBody);
  } catch {
    recordCatalogError({ locale: requestedLocale, reason: 'invalid_json' });
    return { ok: false };
  }
  if (!isPlainRecord(decoded)) {
    recordCatalogError({ locale: requestedLocale, reason: 'invalid_envelope' });
    return { ok: false };
  }
  const payload = 'message' in decoded ? decoded.message : decoded;
  if (!isPlainRecord(payload)) {
    recordCatalogError({ locale: requestedLocale, reason: 'invalid_message_payload' });
    return { ok: false };
  }
  const version =
    typeof payload.version === 'string'
      ? payload.version.trim()
      : typeof payload.version === 'number' && Number.isFinite(payload.version)
        ? String(payload.version)
        : '';
  if (!version) {
    recordCatalogError({ locale: requestedLocale, reason: 'missing_version' });
    return { ok: false };
  }
  if (
    payload.locale !== undefined &&
    (typeof payload.locale !== 'string' || !isSameLanguageOrTag(requestedLocale, payload.locale))
  ) {
    recordCatalogError({
      locale: requestedLocale,
      version,
      reason: 'locale_mismatch',
    });
    return { ok: false };
  }
  const rawMessages = payload.messages;
  if (!isPlainRecord(rawMessages)) {
    recordCatalogError({
      locale: requestedLocale,
      version,
      reason: 'messages_not_an_object',
    });
    return { ok: false };
  }

  const cleanMessages: Record<string, string> = {};
  for (const [key, rawValue] of Object.entries(rawMessages)) {
    if (DISALLOWED_KEYS.has(key)) continue;
    if (typeof rawValue !== 'string' || rawValue.trim() === '') {
      recordCatalogError({
        locale: requestedLocale,
        version,
        key,
        reason: 'empty_or_non_string_message',
      });
      continue;
    }
    if (!validateMessageSyntax(rawValue)) {
      recordCatalogError({
        locale: requestedLocale,
        version,
        key,
        reason: 'invalid_message_syntax',
      });
      continue;
    }
    cleanMessages[key] = rawValue;
  }

  return {
    ok: true,
    bundle: {
      locale: requestedLocale,
      version,
      ...(etag ? { etag } : {}),
      messages: cleanMessages,
    },
  };
}

/**
 * Fetches or revalidates the server's versioned message catalogue for `locale`.
 * Sends `If-None-Match` with the previous `ETag`, invalidates the cached bundle when `version`
 * or `ETag` changes, and falls back to the bundled catalogue on corrupt payloads.
 */
export async function fetchVersionedCatalog(
  source: CatalogRemoteSource,
  locale: string,
  options: {
    signal?: AbortSignal | undefined;
    expectedVersion?: string | undefined;
    onUpdate?: (() => void) | undefined;
  } = {},
): Promise<void> {
  const key = storageKey(source.siteUrl, locale);
  const existing = readStoredBundle(key, locale);
  let previousEtag = existing?.etag;
  if (options.expectedVersion && existing && existing.version !== options.expectedVersion) {
    previousEtag = invalidateIfVersionChanged(
      source.siteUrl,
      locale,
      options.expectedVersion,
      options.onUpdate,
    );
  }

  const dedupeKey = `${key}:${previousEtag ?? ''}`;
  const pending = inFlightRequests.get(dedupeKey);
  if (pending && !options.signal) {
    await pending;
    return;
  }

  const task = (async () => {
    const base = source.siteUrl.replace(/\/+$/, '');
    const url = `${base}${MESSAGE_CATALOG_METHOD}?locale=${encodeURIComponent(locale)}`;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (previousEtag) {
      headers['If-None-Match'] = previousEtag;
    }
    let response: Response;
    try {
      response = await globalThis.fetch(url, {
        method: 'GET',
        credentials: source.credentials ?? 'same-origin',
        cache: 'no-cache',
        headers,
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (error) {
      if (options.signal?.aborted) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      return;
    }

    if (options.signal?.aborted) return;

    if (response.status === 304) {
      const nextEtag = response.headers.get('ETag') ?? previousEtag;
      const cached = readStoredBundle(key, locale);
      if (cached && nextEtag && nextEtag !== cached.etag) {
        writeStoredBundle(key, { ...cached, etag: nextEtag });
      }
      return;
    }

    // Older servers without the OTA catalogue endpoint return 404 or 405; keep bundled catalogue quietly.
    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 404 ||
      response.status === 405 ||
      response.status === 501
    ) {
      return;
    }

    if (!response.ok) {
      if (removeStoredBundle(key)) options.onUpdate?.();
      recordCatalogError({ locale, reason: `http_${response.status}` });
      return;
    }

    const contentType = response.headers.get('Content-Type') ?? '';
    if (!/^application\/(.+\+)?json\b/i.test(contentType)) {
      if (removeStoredBundle(key)) options.onUpdate?.();
      recordCatalogError({ locale, reason: 'non_json_content_type' });
      return;
    }

    let rawBody: string;
    try {
      rawBody = await response.text();
    } catch {
      if (options.signal?.aborted) return;
      if (removeStoredBundle(key)) options.onUpdate?.();
      recordCatalogError({ locale, reason: 'unreadable_body' });
      return;
    }

    const responseEtag = response.headers.get('ETag') ?? undefined;
    const parsed = parseServerPayload(rawBody, locale, responseEtag);
    if (!parsed.ok) {
      // Corrupt server bundle: discard any cached server bundle so bundled catalogue takes over.
      if (removeStoredBundle(key)) options.onUpdate?.();
      return;
    }

    const current = readStoredBundle(key, locale);
    const versionChanged =
      !current ||
      current.version !== parsed.bundle.version ||
      (responseEtag !== undefined && current.etag !== responseEtag);
    if (versionChanged) {
      removeStoredBundle(key);
    }
    writeStoredBundle(key, parsed.bundle);
    options.onUpdate?.();
  })();

  if (!options.signal) {
    inFlightRequests.set(dedupeKey, task);
  }
  try {
    await task;
  } finally {
    if (inFlightRequests.get(dedupeKey) === task) {
      inFlightRequests.delete(dedupeKey);
    }
  }
}

/**
 * Calls `refresh` when the tab is shown again, when the app asks for a new check and when another tab
 * reports a change. Returns the function that stops listening.
 */
export function onCatalogRevalidate(refresh: () => void): () => void {
  const onVisibility = () => {
    if (document.visibilityState !== 'hidden') refresh();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener(CATALOG_REVALIDATE_EVENT, refresh);
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CATALOG_BROADCAST_CHANNEL);
    channel.onmessage = refresh;
  } catch {
    // An old browser has no channel. The other two signals still work.
  }
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener(CATALOG_REVALIDATE_EVENT, refresh);
    channel?.close();
  };
}
