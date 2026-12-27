/**
 * Live setting of the invoices page (CW-P34).
 *
 * The system architect has not chosen the access path to Press yet. The options are a panel on the
 * Press origin or a proxy endpoint on the tenant site. Until that decision the live client stays
 * behind this setting. The setting is off by default.
 *
 * The setting is on only if both values are given:
 * - `VITE_BILLING_LIVE=on`
 * - `VITE_SITE_MANAGER_URL`: the Press origin. The shared check in `src/api/press.ts` validates it.
 *
 * An invalid origin keeps the setting off. The panel then sends no request to Press.
 */
import { readSiteManagerConfig, type SiteManagerEnv } from '@/api/press';

export interface BillingLiveEnv {
  VITE_BILLING_LIVE?: string | undefined;
  VITE_SITE_MANAGER_URL?: string | undefined;
  DEV?: boolean | undefined;
}

export interface BillingLiveConfig {
  /** Press origin. Example: `https://press.example.test`. */
  origin: string;
}

export function readBillingLiveConfig(env: BillingLiveEnv): BillingLiveConfig | undefined {
  if (env.VITE_BILLING_LIVE?.trim() !== 'on') return undefined;
  try {
    const site: SiteManagerEnv = {
      ...(env.VITE_SITE_MANAGER_URL ? { VITE_SITE_MANAGER_URL: env.VITE_SITE_MANAGER_URL } : {}),
      ...(env.DEV !== undefined ? { DEV: env.DEV } : {}),
    };
    const press = readSiteManagerConfig(site);
    return press ? { origin: press.siteManagerUrl } : undefined;
  } catch {
    return undefined;
  }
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
