import { defaultLocaleOf, type AppLanguage } from '../language';

import critical from './critical-messages.json';
import type { Catalog } from './format-message';

/**
 * Critical messages (AJA-4042). A critical message must exist in every open language before a release.
 * Error, payment and sign-in messages are critical. The list is data: `critical-messages.json`.
 * - `areas`: first part of the key. Every key of that area is critical. Example: `payment.card.declined`.
 * - `keys`: single keys from other areas. Example: an error text of a generated surface.
 * Other gaps do not fail the gate; the reader sees the en-GB text for them (IC-16).
 */
export interface CriticalMessages {
  readonly areas: readonly string[];
  readonly keys: readonly string[];
}

export const CRITICAL_MESSAGES: CriticalMessages = critical;

/** The critical keys among the given keys. */
export function criticalKeys(keys: readonly string[], list: CriticalMessages): string[] {
  const areas = new Set(list.areas);
  const named = new Set(list.keys);
  return keys.filter((key) => named.has(key) || areas.has(key.split('.')[0] ?? ''));
}

export interface CriticalGap {
  locale: string;
  key: string;
}

/**
 * Release gate: critical messages that an open language does not have. An empty result passes.
 * `catalogFor` maps an open language to its catalogue name. A language without a catalogue misses every key.
 * An empty or non-text translation counts as missing.
 */
export function missingCriticalMessages(input: {
  catalogs: Readonly<Record<string, Catalog<string>>>;
  source: string;
  openLocales: readonly string[];
  critical: CriticalMessages;
  catalogFor: (locale: string) => string | undefined;
}): CriticalGap[] {
  const keys = criticalKeys(Object.keys(input.catalogs[input.source] ?? {}), input.critical).sort();
  const gaps: CriticalGap[] = [];
  for (const locale of input.openLocales) {
    const name = input.catalogFor(locale);
    const catalog =
      name === undefined
        ? undefined
        : (input.catalogs[name] ?? input.catalogs[defaultLocaleOf(name as AppLanguage)]);
    for (const key of keys) {
      const message: unknown = catalog?.[key];
      if (typeof message !== 'string' || !message.trim()) gaps.push({ locale, key });
    }
  }
  return gaps;
}
