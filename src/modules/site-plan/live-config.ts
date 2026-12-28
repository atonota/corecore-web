/**
 * Live setting of the plan and subscription screen (CW-P35).
 *
 * The system architect has not chosen the access path to Press yet. The options are a panel on the
 * Press origin or a proxy endpoint on the tenant site. Until that decision the live client stays
 * behind this setting. The setting is off by default.
 *
 * The setting is on only if both values are given:
 * - `VITE_PLAN_LIVE=on`
 * - `VITE_SITE_MANAGER_URL`: the origin of the access path. The same check as the invoices page
 *   applies (`../billing/live-config.ts`).
 *
 * An invalid origin keeps the setting off. The panel then sends no plan request.
 */
import { serviceOrigin } from '../billing/live-config';

export interface PlanLiveEnv {
  VITE_PLAN_LIVE?: string | undefined;
  VITE_SITE_MANAGER_URL?: string | undefined;
  DEV?: boolean | undefined;
}

export interface PlanLiveConfig {
  /** Origin of the plan endpoints. Example: `https://press.example.test`. */
  origin: string;
}

/** Reads the setting. `undefined` means off. */
export function readPlanLiveConfig(env: PlanLiveEnv): PlanLiveConfig | undefined {
  if (env.VITE_PLAN_LIVE?.trim() !== 'on') return undefined;
  const origin = serviceOrigin(env.VITE_SITE_MANAGER_URL, env.DEV === true);
  return origin ? { origin } : undefined;
}

/** The setting of this build. Only the named keys are read, so no other build value enters the bundle. */
export function buildPlanLiveConfig(): PlanLiveConfig | undefined {
  return readPlanLiveConfig({
    VITE_PLAN_LIVE: import.meta.env.VITE_PLAN_LIVE,
    VITE_SITE_MANAGER_URL: import.meta.env.VITE_SITE_MANAGER_URL,
    DEV: import.meta.env.DEV,
  });
}
