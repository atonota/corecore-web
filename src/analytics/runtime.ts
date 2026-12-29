/**
 * Lazy vendor runtime (CW-P43, CW-P44, G-135).
 * Downloads only when the visitor consents to at least one configured vendor.
 * Deduplicates each `event_id` per vendor across the lifetime of the runtime (including re-consent)
 * and closes connections immediately on revocation.
 */
import type { ConnectContext, VendorConnection } from './adapter';
import { vendorAdapters } from './adapters';
import { readConsent, type VendorId } from './consent';
import type { AnalyticsEvent, Surface } from './events';
import type { AnalyticsSettings } from './settings';

export interface Runtime {
  /** Opens or closes vendor connections according to the current consent. */
  sync(): void;
  dispatch(event: AnalyticsEvent): void;
  stop(): void;
}

export function createRuntime(surface: Surface, settings: AnalyticsSettings): Runtime {
  const open = new Map<VendorId, VendorConnection>();
  const sentByVendor = new Map<VendorId, Set<string>>();
  const context: ConnectContext = {
    surface,
    document,
    window: window as unknown as ConnectContext['window'],
  };
  const close = (id: VendorId) => {
    open.get(id)?.revoke();
    open.delete(id);
  };
  return {
    sync() {
      const consent = readConsent();
      for (const adapter of vendorAdapters) {
        const vendor = settings[adapter.settingsKey];
        const allowed =
          vendor !== undefined &&
          adapter.surfaces.includes(surface) &&
          consent[adapter.id] === true;
        if (allowed && !open.has(adapter.id)) {
          open.set(adapter.id, adapter.connect(vendor, context));
          if (!sentByVendor.has(adapter.id)) sentByVendor.set(adapter.id, new Set());
        } else if (!allowed && open.has(adapter.id)) {
          close(adapter.id);
        }
      }
    },
    dispatch(event) {
      for (const [id, connection] of open.entries()) {
        let sent = sentByVendor.get(id);
        if (!sent) {
          sent = new Set();
          sentByVendor.set(id, sent);
        }
        if (sent.has(event.event_id)) continue;
        sent.add(event.event_id);
        connection.send(event);
      }
    },
    stop() {
      for (const id of [...open.keys()]) close(id);
    },
  };
}
