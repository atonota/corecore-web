/**
 * Vendor runtime (CW-P43). This chunk loads only after the visitor consents to a vendor.
 * It opens a connection for every vendor with settings, consent and an allowed surface.
 * It closes the connection as soon as consent is withdrawn.
 * A vendor gets each event once: the same `event_id` is never sent twice.
 */
import type { ConnectContext, VendorConnection } from './adapter';
import { vendorAdapters } from './adapters';
import { readConsent, type VendorId } from './consent';
import type { AnalyticsEvent, Surface } from './events';
import type { AnalyticsSettings } from './settings';

export interface Runtime {
  /** Opens or closes connections according to the current consent. */
  sync(): void;
  dispatch(event: AnalyticsEvent): void;
  stop(): void;
}

export function createRuntime(surface: Surface, settings: AnalyticsSettings): Runtime {
  const open = new Map<VendorId, { connection: VendorConnection; sent: Set<string> }>();
  const context: ConnectContext = {
    surface,
    document,
    window: window as unknown as ConnectContext['window'],
  };
  const close = (id: VendorId) => {
    open.get(id)?.connection.revoke();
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
          open.set(adapter.id, { connection: adapter.connect(vendor, context), sent: new Set() });
        } else if (!allowed && open.has(adapter.id)) {
          close(adapter.id);
        }
      }
    },
    dispatch(event) {
      for (const { connection, sent } of open.values()) {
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
