// CW-P40: the support access setting.
//
// The setting is on only if both values are given:
// - `VITE_SUPPORT_ACCESS=on`
// - `VITE_SITE_MANAGER_URL`: the Press origin. An https origin without path, query or
//   credentials. Plain http is accepted only for a local host on the dev server.
// The setting is off by default. Press does not expose `approve_access` and `revoke_access` on the
// customer address yet, so the production build keeps it off. The e2e build turns it on and points
// it at the mock server's sample Press origin. No live system is contacted.

export interface SupportAccessEnv {
  VITE_SUPPORT_ACCESS?: string | undefined;
  VITE_SITE_MANAGER_URL?: string | undefined;
  DEV?: boolean | undefined;
}

export interface SupportAccessConfig {
  /** Press origin. Example: `https://press.example.test`. */
  origin: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Contract: the bare origin of a valid address, `undefined` otherwise. */
function serviceOrigin(raw: string | undefined, dev: boolean): string | undefined {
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

/** Contract: `undefined` unless the setting is exactly `on` and the origin is valid. */
export function readSupportAccessConfig(env: SupportAccessEnv): SupportAccessConfig | undefined {
  if (env.VITE_SUPPORT_ACCESS?.trim() !== 'on') return undefined;
  const origin = serviceOrigin(env.VITE_SITE_MANAGER_URL, env.DEV === true);
  return origin ? { origin } : undefined;
}
