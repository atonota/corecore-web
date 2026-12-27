/**
 * Vendor adapter contract (CW-P44, G-135).
 * Every measurement vendor implements this exact interface.
 */
import type { ConsentPurpose, VendorId } from './consent';
import type { AnalyticsEvent, Surface } from './events';
import type { SettingsKey, VendorSettings } from './settings';

export type { ConsentPurpose };

export interface ConnectContext {
  surface: Surface;
  document: Document;
  window: Window & Record<string, unknown>;
}

export interface VendorConnection {
  send(event: AnalyticsEvent): void;
  /** Stops event delivery, signals opt-out, removes vendor scripts and clears vendor cookies. */
  revoke(): void;
}

export interface VendorAdapter {
  id: VendorId;
  settingsKey: SettingsKey;
  surfaces: readonly Surface[];
  purpose: ConsentPurpose;
  /** Script address; defaults to the real vendor URL unless `settings.scriptBase` is provided. */
  scriptUrl(settings: VendorSettings): string;
  /** Maps an internal event into the vendor queue arguments. */
  map(event: AnalyticsEvent, settings: VendorSettings, origin: string): readonly unknown[];
  connect(settings: VendorSettings, context: ConnectContext): VendorConnection;
}
