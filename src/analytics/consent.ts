/**
 * Consent store for measurement vendors (CW-P43). The visitor chooses each vendor separately.
 * The choice is kept in the browser. Without a stored `true` value, no vendor code loads.
 * Other tabs learn about a change through the `storage` event.
 */
export const VENDOR_IDS = ['yandex-metrica', 'ga4', 'gtm'] as const;
export type VendorId = (typeof VENDOR_IDS)[number];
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

/** Has the visitor made a choice? */
export function hasConsentDecision(): boolean {
  return storage()?.getItem(CONSENT_STORAGE_KEY) != null;
}

/** Stored choices. Unknown keys and non-boolean values are dropped. */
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

/** Saves the choices for each vendor. */
export function saveConsent(choices: ConsentChoices): void {
  const vendors: ConsentChoices = {};
  for (const id of VENDOR_IDS) if (typeof choices[id] === 'boolean') vendors[id] = choices[id];
  storage()?.setItem(CONSENT_STORAGE_KEY, JSON.stringify({ v: 1, vendors, at: Date.now() }));
  notify();
}

/** Withdraws every consent. Open vendor connections close at once. */
export function withdrawConsent(): void {
  storage()?.removeItem(CONSENT_STORAGE_KEY);
  notify();
}

/** Calls `listener` after every change. Changes from other tabs are included. */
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
