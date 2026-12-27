/**
 * Vendor adapter contract (CW-P43). An adapter turns a screen event into one vendor's format.
 *
 * - `settingsKey`: where the vendor id lives in the settings (`settings.ts`).
 * - `surfaces`: the pages where the vendor may run.
 * - `purpose`: the consent purpose shown to the visitor.
 * - `map`: event mapping. It returns the vendor call for an event.
 * - `connect`: loads the vendor code. It runs only after consent.
 * - The returned connection's `revoke` withdraws consent: sending stops and the code is removed.
 */
import type { VendorId } from './consent';
import type { AnalyticsEvent, Surface } from './events';
import type { SettingsKey, VendorSettings } from './settings';

export type ConsentPurpose = 'analytics' | 'marketing';

export interface ConnectContext {
  surface: Surface;
  document: Document;
  window: Window & Record<string, unknown>;
}

export interface VendorConnection {
  send(event: AnalyticsEvent): void;
  /** Consent withdrawn: no further request, vendor script removed, vendor told to stop. */
  revoke(): void;
}

export interface VendorAdapter {
  id: VendorId;
  settingsKey: SettingsKey;
  surfaces: readonly Surface[];
  purpose: ConsentPurpose;
  /** Vendor script address. The real vendor address is the default. */
  scriptUrl(settings: VendorSettings): string;
  /** Vendor call for the event. */
  map(event: AnalyticsEvent, settings: VendorSettings, origin: string): readonly unknown[];
  connect(settings: VendorSettings, context: ConnectContext): VendorConnection;
}
