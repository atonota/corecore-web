/**
 * Live setting of the invoices page (CW-P34).
 *
 * The system architect has not chosen the access path to Press yet. The options are a panel on the
 * Press origin or a proxy endpoint on the tenant site. Until that decision the live client stays
 * behind this setting. The setting is off by default.
 *
 * The setting is on only if both values are given:
 * - `VITE_BILLING_LIVE=on`
 * - `VITE_SITE_MANAGER_URL`: the Press origin. It follows the same rule as `src/api/press.ts`:
 *   an https origin without path, query or credentials. Plain http is accepted only for a local
 *   host on the dev server. The check is written here so the bundle has no shared chunk named after
 *   the service (`scripts/check-dist-names.mjs`).
 *
 * An invalid origin keeps the setting off. The panel then sends no request to Press.
 */
export interface BillingLiveEnv {
  VITE_BILLING_LIVE?: string | undefined;
  VITE_SITE_MANAGER_URL?: string | undefined;
  DEV?: boolean | undefined;
}

export interface BillingLiveConfig {
  /** Press origin. Example: `https://press.example.test`. */
  origin: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The origin of a valid address. `undefined` for an invalid one. The plan screen (CW-P35) uses it too. */
export function serviceOrigin(raw: string | undefined, dev: boolean): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  const local = LOCAL_HOSTS.has(url.hostname) || url.hostname.endsWith('.localhost');
  const secure = url.protocol === 'https:' || (dev && url.protocol === 'http:' && local);
  const bare =
    url.username === '' &&
    url.password === '' &&
    (url.pathname === '/' || url.pathname === '') &&
    url.search === '' &&
    url.hash === '';
  return secure && bare ? url.origin : undefined;
}

export function readBillingLiveConfig(env: BillingLiveEnv): BillingLiveConfig | undefined {
  if (env.VITE_BILLING_LIVE?.trim() !== 'on') return undefined;
  const origin = serviceOrigin(env.VITE_SITE_MANAGER_URL, env.DEV === true);
  return origin ? { origin } : undefined;
}

/**
 * The setting of this build. Only the two named keys are read. Passing the whole `import.meta.env`
 * object would copy every build value into the bundle.
 */
export function buildBillingLiveConfig(): BillingLiveConfig | undefined {
  return readBillingLiveConfig({
    VITE_BILLING_LIVE: import.meta.env.VITE_BILLING_LIVE,
    VITE_SITE_MANAGER_URL: import.meta.env.VITE_SITE_MANAGER_URL,
    DEV: import.meta.env.DEV,
  });
}
