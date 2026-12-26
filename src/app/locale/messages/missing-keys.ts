/**
 * Missing translation counter (CW-P20, GILT observability).
 *
 * A key whose text falls back to the source catalogue (`en-GB`) is counted with its language tag.
 * When the page closes, all counts go to the server in one request (`navigator.sendBeacon`).
 * The record holds only the key, the language tag and the count. Message values are never stored,
 * so no e-mail, name or record content can reach the record.
 */

/** One record line. Example: key `controls.switch.status.on`, locale `fi-FI`, count 3. */
export interface MissingKeyEntry {
  key: string;
  locale: string;
  count: number;
}

/**
 * Upper bound of distinct key and language pairs in one page visit.
 * A beacon body is limited to about 64 KB. 500 lines stay well under that limit.
 */
export const MISSING_KEY_LIMIT = 500;

/** Server endpoint of the missing key count (CC-P317). The path is relative to the site origin. */
export const MISSING_KEYS_PATH = '/api/method/platform_core.api.locale.record_missing_keys';

export interface MissingKeyLog {
  /** Counts one fallback. A new pair over the limit is dropped; a known pair is still counted. */
  record: (locale: string, key: string) => void;
  /** Returns the counts and empties the log. */
  drain: () => MissingKeyEntry[];
}

export function createMissingKeyLog(limit = MISSING_KEY_LIMIT): MissingKeyLog {
  const counts = new Map<string, MissingKeyEntry>();
  return {
    record(locale, key) {
      const id = `${locale}\u0000${key}`;
      const entry = counts.get(id);
      if (entry) entry.count += 1;
      else if (counts.size < limit) counts.set(id, { key, locale, count: 1 });
    },
    drain() {
      const entries = [...counts.values()].map(({ key, locale, count }) => ({
        key,
        locale,
        count,
      }));
      counts.clear();
      return entries;
    },
  };
}

/** Sends the record with a beacon. Returns `false` if the browser has no beacon or refused it. */
function sendWithBeacon(url: string, entries: MissingKeyEntry[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return false;
  const body = new Blob([JSON.stringify({ entries })], { type: 'application/json' });
  try {
    return navigator.sendBeacon(url, body);
  } catch {
    return false;
  }
}

/**
 * Sends the log when the page closes. `pagehide` fires on close, reload and navigation away.
 * Phones often skip `pagehide`. So a page that turns hidden (`visibilitychange`) also sends.
 * Counts after a send start again from zero, so no count is sent twice.
 * Returns the function that removes the listeners.
 */
export function startMissingKeyReporter(
  log: MissingKeyLog,
  url: string,
  target: Window = window,
): () => void {
  const flush = () => {
    const entries = log.drain();
    if (entries.length > 0) sendWithBeacon(url, entries);
  };
  const onVisibility = () => {
    if (target.document.visibilityState === 'hidden') flush();
  };
  target.addEventListener('pagehide', flush);
  target.document.addEventListener('visibilitychange', onVisibility);
  return () => {
    target.removeEventListener('pagehide', flush);
    target.document.removeEventListener('visibilitychange', onVisibility);
  };
}
