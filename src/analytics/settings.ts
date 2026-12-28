/**
 * Vendor settings loader (CW-P43, CW-P44, G-135). Vendor ids never live in the repository.
 * 1. Tenant/platform server `<meta name="atonota-olcum-ayarlari" content='...'>` takes priority.
 * 2. Otherwise the build-time `VITE_OLCUM_AYARLARI` setting is read (empty in production).
 * Invalid settings are dropped; without settings, no vendor is offered.
 */
import type { ConsentPurpose, VendorId } from './consent';
import type { Surface } from './events';

export const ANALYTICS_SETTINGS_META = 'atonota-olcum-ayarlari';

export interface VendorSettings {
  /** Vendor account or pixel identifier. */
  id: string;
  /** Optional script base override (`https://` origin or same-origin path) for fake-vendor testing. */
  scriptBase?: string;
  /** Yandex Metrica only: enables session recording on unauthenticated (`public`) pages. */
  sessionReplay?: boolean;
  /** Optional Google Ads conversion label. */
  conversionLabel?: string;
  /** Optional AdRoll pixel identifier when distinct from advertiser id. */
  pixelId?: string;
}

export interface AnalyticsSettings {
  yandexMetrica?: VendorSettings;
  ga4?: VendorSettings;
  gtm?: VendorSettings;
  googleAds?: VendorSettings;
  metaPixel?: VendorSettings;
  criteo?: VendorSettings;
  adroll?: VendorSettings;
}

export type SettingsKey = keyof AnalyticsSettings;

export const SETTINGS_KEYS: Readonly<Record<VendorId, SettingsKey>> = {
  'yandex-metrica': 'yandexMetrica',
  ga4: 'ga4',
  gtm: 'gtm',
  'google-ads': 'googleAds',
  'meta-pixel': 'metaPixel',
  criteo: 'criteo',
  adroll: 'adroll',
};

export interface VendorDescriptor {
  id: VendorId;
  settingsKey: SettingsKey;
  surfaces: readonly Surface[];
  purpose: ConsentPurpose;
}

/** Static metadata used by consent controls without importing vendor adapter code. */
export const VENDOR_DESCRIPTORS: readonly VendorDescriptor[] = [
  {
    id: 'yandex-metrica',
    settingsKey: 'yandexMetrica',
    surfaces: ['public', 'authenticated'],
    purpose: 'analytics',
  },
  {
    id: 'ga4',
    settingsKey: 'ga4',
    surfaces: ['public', 'authenticated'],
    purpose: 'analytics',
  },
  {
    id: 'gtm',
    settingsKey: 'gtm',
    surfaces: ['public'],
    purpose: 'marketing',
  },
  {
    id: 'google-ads',
    settingsKey: 'googleAds',
    surfaces: ['public', 'authenticated'],
    purpose: 'marketing',
  },
  {
    id: 'meta-pixel',
    settingsKey: 'metaPixel',
    surfaces: ['public', 'authenticated'],
    purpose: 'marketing',
  },
  {
    id: 'criteo',
    settingsKey: 'criteo',
    surfaces: ['public', 'authenticated'],
    purpose: 'marketing',
  },
  {
    id: 'adroll',
    settingsKey: 'adroll',
    surfaces: ['public', 'authenticated'],
    purpose: 'marketing',
  },
];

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
    if (typeof v['scriptBase'] !== 'string' || !isAllowedScriptBase(v['scriptBase'])) {
      return undefined;
    }
    out.scriptBase = v['scriptBase'].replace(/\/+$/, '');
  }
  if (key === 'yandexMetrica' && v['sessionReplay'] === true) {
    out.sessionReplay = true;
  }
  if (v['conversionLabel'] !== undefined) {
    if (typeof v['conversionLabel'] !== 'string' || !ID.test(v['conversionLabel'])) {
      return undefined;
    }
    out.conversionLabel = v['conversionLabel'];
  }
  if (v['pixelId'] !== undefined) {
    if (typeof v['pixelId'] !== 'string' || !ID.test(v['pixelId'])) {
      return undefined;
    }
    out.pixelId = v['pixelId'];
  }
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

/** Reads measurement settings, preferring server meta tag over build environment variable. */
export function readAnalyticsSettings(
  doc: Document | undefined = globalThis.document,
  platform: string | undefined = import.meta.env.VITE_OLCUM_AYARLARI,
): AnalyticsSettings {
  const meta = doc?.querySelector<HTMLMetaElement>(`meta[name="${ANALYTICS_SETTINGS_META}"]`);
  const fromServer = meta?.content?.trim();
  return parseAnalyticsSettings(fromServer ? fromServer : platform);
}
