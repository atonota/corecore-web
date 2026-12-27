/**
 * Vendor settings (CW-P43). Vendor ids never live in the repository.
 * 1. The tenant or platform server writes the settings into the page:
 *    `<meta name="atonota-olcum-ayarlari" content='{"ga4":{"id":"..."}}'>`.
 * 2. Without that element, the platform build value `VITE_OLCUM_AYARLARI` is used.
 * Invalid settings are dropped. Without settings, no vendor is offered.
 */
import type { VendorId } from './consent';

export const ANALYTICS_SETTINGS_META = 'atonota-olcum-ayarlari';

export interface VendorSettings {
  /** Vendor account id. Example: a GA4 measurement id. */
  id: string;
  /**
   * Vendor script root. Defaults to the real vendor address. Tests give a fake vendor here.
   * Only an `https://` origin or a same-origin path is accepted.
   */
  scriptBase?: string;
  /** Yandex Metrica only: session recording. It runs only on pages without a session. */
  sessionReplay?: boolean;
}

export interface AnalyticsSettings {
  yandexMetrica?: VendorSettings;
  ga4?: VendorSettings;
  gtm?: VendorSettings;
}

export type SettingsKey = keyof AnalyticsSettings;

/** Settings key of each vendor. */
export const SETTINGS_KEYS: Readonly<Record<VendorId, SettingsKey>> = {
  'yandex-metrica': 'yandexMetrica',
  ga4: 'ga4',
  gtm: 'gtm',
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const HTTPS_ORIGIN = /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[A-Za-z0-9._~/-]*)?$/;
const SAME_ORIGIN_PATH = /^\/(?!\/)[A-Za-z0-9._~/-]*$/;

export function isAllowedScriptBase(base: string): boolean {
  return HTTPS_ORIGIN.test(base) || SAME_ORIGIN_PATH.test(base);
}

function parseVendor(value: unknown, key: SettingsKey): VendorSettings | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (typeof v['id'] !== 'string' || !ID.test(v['id'])) return undefined;
  const out: VendorSettings = { id: v['id'] };
  if (v['scriptBase'] !== undefined) {
    if (typeof v['scriptBase'] !== 'string' || !isAllowedScriptBase(v['scriptBase']))
      return undefined;
    out.scriptBase = v['scriptBase'].replace(/\/+$/, '');
  }
  if (key === 'yandexMetrica' && v['sessionReplay'] === true) out.sessionReplay = true;
  return out;
}

export function parseAnalyticsSettings(raw: string | undefined | null): AnalyticsSettings {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof value !== 'object' || value === null) return {};
  const out: AnalyticsSettings = {};
  for (const key of Object.values(SETTINGS_KEYS)) {
    const vendor = parseVendor((value as Record<string, unknown>)[key], key);
    if (vendor) out[key] = vendor;
  }
  return out;
}

/** Reads the settings. The server element wins over the build value. */
export function readAnalyticsSettings(
  doc: Document | undefined = globalThis.document,
  platform: string | undefined = import.meta.env.VITE_OLCUM_AYARLARI,
): AnalyticsSettings {
  const meta = doc?.querySelector<HTMLMetaElement>(`meta[name="${ANALYTICS_SETTINGS_META}"]`);
  const fromServer = meta?.content?.trim();
  return parseAnalyticsSettings(fromServer ? fromServer : platform);
}
