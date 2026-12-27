import type { MessageKey } from './en-GB';
import { longestTextLength, type Catalog } from './format-message';

/**
 * Optional character limit per key (CW-P23). A key without a limit has no length check.
 * Use a limit where the text sits in a fixed space, for example a switch label or a button.
 * The length is the longest text the message can show; variables are not counted.
 * `npm test` fails when a translation is longer (`cw_p23.node.test.ts`).
 */
export const MESSAGE_LIMITS: Readonly<Partial<Record<MessageKey, number>>> = {
  'controls.switch.status.off': 12,
  'controls.switch.status.on': 12,
  'demo.idempotency.create.action': 24,
  'demo.idempotency.update.action': 24,
  'tourDemo.form.save': 24,
};

export interface LengthViolation {
  catalog: string;
  key: string;
  length: number;
  limit: number;
}

/** Every message in every catalogue that is longer than its key's limit. */
export function lengthViolations(
  catalogs: Readonly<Record<string, Catalog<string>>>,
  limits: Readonly<Partial<Record<string, number>>>,
): LengthViolation[] {
  const hits: LengthViolation[] = [];
  for (const [catalog, messages] of Object.entries(catalogs)) {
    for (const [key, limit] of Object.entries(limits)) {
      const message = messages[key];
      if (limit === undefined || message === undefined) continue;
      const length = longestTextLength(message);
      if (length > limit) hits.push({ catalog, key, length, limit });
    }
  }
  return hits;
}
