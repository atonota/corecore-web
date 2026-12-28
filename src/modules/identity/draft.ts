/**
 * Keeps one typed value for one purpose: the person signs in again. `Page.tsx` deletes it as soon
 * as the person goes to another place of the panel. The value stays in
 * this browser tab and never goes into the address of the page. Without browser storage the value
 * is lost and the page works as before.
 */
import type { Environment } from './model';
import type { Problem } from './problem';

const KEY = 'identity.draft';

export type Field = 'organization' | 'application' | 'address' | 'email';

/** The open organization and application. An empty text means that none was open. */
export interface Place {
  organization: string;
  application: string;
}

export interface Draft extends Place {
  user: string;
  /** The field of the value. */
  field: Field;
  value: string;
  /** Only for a new application. */
  environment?: Environment | undefined;
  /** Why the form was drawn again. It never comes from the storage. */
  problem?: Problem | undefined;
}

export function saveDraft(draft: Draft): void {
  // Without a known person nobody could check who gets the value back.
  if (!draft.user) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Storage is closed.
  }
}

/** The person changed the environment after an error. Without a kept value nothing happens. */
export function amendDraft(environment: Environment): void {
  try {
    const kept = sessionStorage.getItem(KEY);
    if (kept) sessionStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(kept), environment }));
  } catch {
    // Storage is closed.
  }
}

/**
 * The value for this person. Another account never gets it. An address of the page that names
 * another place does not get it either. An address without a place takes the place of the value.
 */
export function readDraft(params: URLSearchParams, user: string): Draft | undefined {
  try {
    const draft = JSON.parse(sessionStorage.getItem(KEY) ?? '') as Draft;
    const [organization, application] = ['organization', 'application'].map((name) =>
      params.get(name),
    );
    const here =
      (!organization && !application) ||
      (organization === draft.organization && (application ?? '') === draft.application);
    return here && !!user && draft.user === user && typeof draft.value === 'string'
      ? // The storage can hold anything. Everything but "live" becomes the safe choice.
        {
          ...draft,
          environment: draft.environment === 'live' ? 'live' : 'test',
          problem: undefined,
        }
      : undefined;
  } catch {
    return undefined;
  }
}

/** With a field only the value of that field goes. */
export function dropDraft(field?: Field): void {
  try {
    if (field && (JSON.parse(sessionStorage.getItem(KEY) ?? '') as Draft).field !== field) return;
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage is closed.
  }
}
