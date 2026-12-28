/**
 * Consent store for measurement vendors (CW-P43, CW-P44, G-135).
 * Without an explicit stored `true` choice, no vendor script loads and no request is sent.
 * Choices sync across tabs via the `storage` event.
 */
export type ConsentPurpose = 'analytics' | 'marketing';

export const VENDOR_IDS = [
  'yandex-metrica',
  'ga4',
  'gtm',
  'google-ads',
  'meta-pixel',
  'criteo',
  'adroll',
] as const;
export type VendorId = (typeof VENDOR_IDS)[number];

export const VENDOR_PURPOSES: Readonly<Record<VendorId, ConsentPurpose>> = {
  'yandex-metrica': 'analytics',
  ga4: 'analytics',
  gtm: 'marketing',
  'google-ads': 'marketing',
  'meta-pixel': 'marketing',
  criteo: 'marketing',
  adroll: 'marketing',
};

export type ConsentChoices = Partial<Record<VendorId, boolean>>;

export const CONSENT_STORAGE_KEY = 'atonota.olcum-rizasi';

type Listener = () => void;
const listeners = new Set<Listener>();

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** True when the visitor has saved an explicit consent decision. */
export function hasConsentDecision(): boolean {
  return storage()?.getItem(CONSENT_STORAGE_KEY) != null;
}

/** Reads stored boolean choices per vendor. Unknown or malformed entries are ignored. */
export function readConsent(): ConsentChoices {
  const raw = storage()?.getItem(CONSENT_STORAGE_KEY);
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as { vendors?: Record<string, unknown> };
    const out: ConsentChoices = {};
    for (const id of VENDOR_IDS) {
      const choice = value.vendors?.[id];
      if (typeof choice === 'boolean') out[id] = choice;
    }
    return out;
  } catch {
    return {};
  }
}

function notify() {
  for (const listener of [...listeners]) listener();
}

/** Saves explicit vendor choices and notifies active runtime listeners. */
export function saveConsent(choices: ConsentChoices): void {
  const vendors: ConsentChoices = {};
  for (const id of VENDOR_IDS) {
    if (typeof choices[id] === 'boolean') vendors[id] = choices[id];
  }
  storage()?.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ v: 1, vendors, at: Date.now() }));
  notify();
}

/** Builds updated choices for every vendor matching `purpose` while preserving other purposes. */
export function choicesForPurpose(
  purpose: ConsentPurpose,
  allowed: boolean,
  current: ConsentChoices = readConsent(),
): ConsentChoices {
  const next: ConsentChoices = { ...current };
  for (const id of VENDOR_IDS) {
    if (VENDOR_PURPOSES[id] === purpose) next[id] = allowed;
  }
  return next;
}

/** Saves consent for all vendors of a purpose (for example `analytics` or `marketing`). */
export function savePurposeConsent(purpose: ConsentPurpose, allowed: boolean): void {
  saveConsent(choicesForPurpose(purpose, allowed));
}

/** Withdraws all consent immediately across active connections. */
export function withdrawConsent(): void {
  storage()?.removeItem(CONSENT_STORAGE_KEY);
  notify();
}

/** Subscribes to local and cross-tab consent updates. */
export function subscribeConsent(listener: Listener): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CONSENT_STORAGE_KEY) listener();
  };
  globalThis.addEventListener?.('storage', onStorage);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener?.('storage', onStorage);
  };
}
