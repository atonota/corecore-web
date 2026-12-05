/**
 * Rules of the G-139 tour engine. This file holds pure functions; it does not use React.
 *
 * - Tour content lives in the UI (`TourDefinition`). The server keeps only the progress.
 * - Progress is stored by a user + tour + version key. The server knows the user from the session.
 * - When the tour version changes, only unseen steps are shown.
 * - A step target is found by `data-tour-id` or by doctype + field name. A step without a target is skipped.
 * Contract: atonota/corecore `contracts/platform_core-tour.openapi.yaml`.
 */

export type TourStatus = 'active' | 'snoozed' | 'skipped' | 'completed';

/** Target of a step. Either `tourId`, or `doctype` with `fieldname`, is given. A step without a target opens centred. */
export type TourTarget = { tourId: string } | { doctype: string; fieldname: string };

export interface TourStep {
  /** Stable step ID. Lower-case letters, digits, dot, hyphen and underscore. */
  id: string;
  title: string;
  body: string;
  target?: TourTarget;
}

export interface TourDefinition {
  /** Stable tour ID. Example: `leave-application`. */
  id: string;
  /** Content version. Incremented when a new step is added. */
  version: number;
  /** Tour name shown in the panel. */
  label: string;
  steps: readonly TourStep[];
}

/** Progress on the server. Field names are the names in the contract. */
export interface TourProgress {
  tour_id: string;
  version: number;
  status: TourStatus;
  current_step: string | null;
  seen_steps: string[];
}

export interface TourPlan {
  open: boolean;
  steps: TourStep[];
  index: number;
}

export type TourEvent =
  | { kind: 'show'; step: string }
  | { kind: 'snooze' }
  | { kind: 'skip' }
  | { kind: 'complete' }
  | { kind: 'restart' };

export const TOUR_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,79}$/;
export const TOUR_STATUSES: readonly TourStatus[] = ['active', 'snoozed', 'skipped', 'completed'];
export const MAX_SEEN_STEPS = 200;
export const MAX_TOUR_VERSION = 100_000;

const closed: TourPlan = { open: false, steps: [], index: 0 };

/** Says at the start of a visit whether the tour opens and which steps are shown. */
export function planTour(
  definition: TourDefinition,
  progress: TourProgress | null,
  options: { restart?: boolean } = {},
): TourPlan {
  const all = [...definition.steps];
  if (!progress || options.restart) return { open: all.length > 0, steps: all, index: 0 };
  const seen = new Set(progress.seen_steps);
  if (progress.version < definition.version) {
    // New version: only the new steps, whatever the previous state was.
    const fresh = all.filter((step) => !seen.has(step.id));
    return fresh.length > 0 ? { open: true, steps: fresh, index: 0 } : closed;
  }
  if (progress.status === 'completed' || progress.status === 'skipped') return closed;
  // Resume: unseen steps and the step where the user stopped. It opens at that step.
  const pending = all.filter((step) => !seen.has(step.id) || step.id === progress.current_step);
  if (pending.length === 0) return closed;
  const index = Math.max(
    0,
    pending.findIndex((step) => step.id === progress.current_step),
  );
  return { open: true, steps: pending, index };
}

function unique(steps: readonly string[]): string[] {
  return [...new Set(steps)].slice(0, MAX_SEEN_STEPS);
}

/** Computes the progress after an event. The version is always the definition's version. */
export function progressAfter(
  definition: TourDefinition,
  progress: TourProgress | null,
  event: TourEvent,
): TourProgress {
  const base: TourProgress = {
    tour_id: definition.id,
    version: definition.version,
    status: 'active',
    current_step: progress?.current_step ?? null,
    seen_steps: [...(progress?.seen_steps ?? [])],
  };
  switch (event.kind) {
    case 'show':
      return {
        ...base,
        current_step: event.step,
        seen_steps: unique([...base.seen_steps, event.step]),
      };
    case 'snooze':
      return { ...base, status: 'snoozed' };
    case 'skip':
      // The steps of a skipped version count as seen. The next version shows only new steps.
      return {
        ...base,
        status: 'skipped',
        seen_steps: unique([...base.seen_steps, ...definition.steps.map((step) => step.id)]),
      };
    case 'complete':
      return { ...base, status: 'completed', current_step: null };
    case 'restart':
      return { ...base, current_step: definition.steps[0]?.id ?? null, seen_steps: [] };
  }
}

/** Writes a CSS attribute value safely inside quotes. */
function attr(value: string): string {
  return `"${value.replace(/["\\]/g, '\\$&')}"`;
}

/** Finds the target element of a step. Returns `null` if not found. */
export function resolveTarget(target: TourTarget, root: ParentNode = document): HTMLElement | null {
  if ('tourId' in target) {
    return root.querySelector<HTMLElement>(`[data-tour-id=${attr(target.tourId)}]`);
  }
  return root.querySelector<HTMLElement>(
    `[data-doctype=${attr(target.doctype)}] [data-fieldname=${attr(target.fieldname)}]`,
  );
}

/** Steps that can be shown on the page: steps without a target and steps whose target is found. */
export function visibleSteps(steps: readonly TourStep[], root: ParentNode = document): TourStep[] {
  return steps.filter((step) => !step.target || resolveTarget(step.target, root) !== null);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isIdentifier = (value: unknown): value is string =>
  typeof value === 'string' && TOUR_ID_PATTERN.test(value);

/** Checks a value from the server or browser storage against the contract. */
export function isTourProgress(value: unknown): value is TourProgress {
  return (
    isRecord(value) &&
    isIdentifier(value.tour_id) &&
    typeof value.version === 'number' &&
    Number.isInteger(value.version) &&
    value.version >= 1 &&
    value.version <= MAX_TOUR_VERSION &&
    TOUR_STATUSES.includes(value.status as TourStatus) &&
    (value.current_step === null || isIdentifier(value.current_step)) &&
    Array.isArray(value.seen_steps) &&
    value.seen_steps.length <= MAX_SEEN_STEPS &&
    value.seen_steps.every(isIdentifier)
  );
}

/** The server's merge rule. The memory and browser stores apply the same rule. */
export function mergeProgress(
  stored: TourProgress | null,
  incoming: TourProgress,
  restart = false,
): TourProgress {
  if (!stored || restart) return { ...incoming, seen_steps: [...incoming.seen_steps] };
  const seen = unique([...stored.seen_steps, ...incoming.seen_steps]);
  if (incoming.version < stored.version) return { ...stored, seen_steps: seen };
  return { ...incoming, seen_steps: seen };
}
