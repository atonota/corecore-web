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
 * - An access path that gives the app key of `get_subscription_info` and the Press CSRF token of
 *   every writing call. The browser build has none until the architect decides, so the setting is
 *   off. Only the e2e build passes the stand-in path of the mock server.
 *
 * An invalid origin keeps the setting off. The panel then sends no plan request.
 *
 * Build gate: the production build has no access path yet, so it carries neither the plan client
 * (`../client.ts`) nor the live plan screen (`SubscriptionView.tsx`). Both check
 * `import.meta.env.MODE !== 'production'`, which is fixed at build time. The e2e build and the tests
 * keep both. Remove the gate together with the stand-in path when the architect chooses the path.
 * The production bundle then carries the five contract paths again. Add their five CW-P35 entries
 * back to `scripts/dist-name-exceptions.json` and measure the bundle size again.
 */
import { serviceOrigin } from '../billing/live-config';
import type { TermsLinks } from './subscription';

export interface PlanLiveEnv {
  VITE_PLAN_LIVE?: string | undefined;
  VITE_SITE_MANAGER_URL?: string | undefined;
  DEV?: boolean | undefined;
}

/** Values the access path adds to the contract calls. `undefined` means the value is missing. */
export interface PlanAccess {
  /** App subscription key that `get_subscription_info` requires. */
  secretKey: () => string | undefined;
  /** CSRF token of the Press session. Every POST call of the contract requires it. */
  csrfToken: () => string | undefined;
}

export interface PlanAccessPath {
  access: PlanAccess;
  /** Addresses of the three contract texts. Without all three the payment stays closed. */
  terms?: Partial<TermsLinks> | undefined;
}

export interface PlanLiveConfig {
  /** Origin of the plan endpoints. Example: `https://press.example.test`. */
  origin: string;
  access: PlanAccess;
  terms: TermsLinks | null;
}

/** Only an https address is a contract link. */
function https(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** All three https addresses, or `null`. */
function readTerms(terms: Partial<TermsLinks> | undefined): TermsLinks | null {
  const { distanceSales, preliminaryInformation, privacyNotice } = terms ?? {};
  return distanceSales &&
    preliminaryInformation &&
    privacyNotice &&
    [distanceSales, preliminaryInformation, privacyNotice].every(https)
    ? { distanceSales, preliminaryInformation, privacyNotice }
    : null;
}

/** Reads the setting. `undefined` means off. */
export function readPlanLiveConfig(
  env: PlanLiveEnv,
  path?: PlanAccessPath,
): PlanLiveConfig | undefined {
  if (env.VITE_PLAN_LIVE?.trim() !== 'on' || !path) return undefined;
  const origin = serviceOrigin(env.VITE_SITE_MANAGER_URL, env.DEV === true);
  return origin ? { origin, access: path.access, terms: readTerms(path.terms) } : undefined;
}

/** Stand-in values of the e2e mock server (`src/mocks/press-plans.ts`). They are not real keys. */
export const SAMPLE_PLAN_ACCESS = { secretKey: 'sample-app-key', csrfToken: 'sample-press-csrf' };

const samplePath = (origin: string | undefined): PlanAccessPath => ({
  access: {
    secretKey: () => SAMPLE_PLAN_ACCESS.secretKey,
    csrfToken: () => SAMPLE_PLAN_ACCESS.csrfToken,
  },
  terms: {
    distanceSales: `${origin}/terms/distance-sales`,
    preliminaryInformation: `${origin}/terms/preliminary-information`,
    privacyNotice: `${origin}/terms/privacy-notice`,
  },
});

/**
 * The setting of this build. Only the named keys are read, so no other build value enters the bundle.
 * The browser build has no access path yet, so it stays off. The mode is fixed at build time: the
 * production bundle keeps neither the reader nor the stand-in path of the e2e build.
 */
export function buildPlanLiveConfig(): PlanLiveConfig | undefined {
  if (import.meta.env.MODE !== 'e2e') return undefined;
  const origin = import.meta.env.VITE_SITE_MANAGER_URL;
  return readPlanLiveConfig(
    {
      VITE_PLAN_LIVE: import.meta.env.VITE_PLAN_LIVE,
      VITE_SITE_MANAGER_URL: origin,
      DEV: import.meta.env.DEV,
    },
    samplePath(origin),
  );
}
