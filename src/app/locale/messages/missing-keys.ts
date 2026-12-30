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
  /**
   * Counts one fallback. A key counts once per page and language, so redrawing the same screen
   * does not raise the count. A new pair over the limit is dropped.
   */
  record: (locale: string, key: string, page?: string) => void;
  /** Returns the counts and empties the log. Pages already counted stay counted. */
  drain: () => MissingKeyEntry[];
  /** Forgets the counts and the counted pages. Used when the site changes. */
  clear: () => void;
}

export function createMissingKeyLog(limit = MISSING_KEY_LIMIT): MissingKeyLog {
  const counts = new Map<string, MissingKeyEntry>();
  const seen = new Set<string>();
  return {
    record(locale, key, page = '') {
      const id = `${locale}\u0000${key}`;
      const visit = `${id}\u0000${page}`;
      if (seen.has(visit)) return;
      const entry = counts.get(id);
      if (!entry && counts.size >= limit) return;
      // The page memory has an upper bound too. Past it, a key still counts once per send.
      if (seen.size < limit * 10) seen.add(visit);
      if (entry) entry.count += 1;
      else counts.set(id, { key, locale, count: 1 });
    },
    drain() {
      const entries = [...counts.values()];
      counts.clear();
      return entries;
    },
    clear() {
      counts.clear();
      seen.clear();
    },
  };
}

export interface MissingKeyReporterOptions {
  /**
   * Reads the session's CSRF token at send time. A beacon cannot set the `X-Frappe-CSRF-Token`
   * header, so the token goes in the body as `csrf_token`. Frappe reads it there and removes it
   * before the endpoint runs. The token is not personal data and is never logged.
   */
  csrf?: () => string | undefined;
  target?: Window;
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
  { csrf, target = window }: MissingKeyReporterOptions = {},
): () => void {
  const flush = () => {
    const entries = log.drain();
    if (!entries.length) return;
    const token = csrf?.();
    try {
      navigator.sendBeacon(
        url,
        new Blob([JSON.stringify(token ? { csrf_token: token, entries } : { entries })], {
          type: 'application/json',
        }),
      );
    } catch {
      // Reporting is optional when the browser blocks beacons.
    }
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
