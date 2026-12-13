/**
 * Feature flag of a module package (G-106): the server's answer and the read-only state.
 * The flag reads the server gate: `platform_core.subscription.feature_decision`.
 * Server actions and record events use the same decision. The screen makes no decision of its own.
 */
import { createContext, useContext } from 'react';

import { object } from './contracts';

/** The page that shows the plan. The upgrade call leads here. */
export const UPGRADE_PATH = '/site-plan';

const REASONS = ['trial_ended', 'plan', 'suspended'] as const;
export type Reason = (typeof REASONS)[number];
export interface FeatureDecision {
  read: boolean;
  write: boolean;
  /** Why writing is closed for the whole application. `null` if the plan lacks only this feature. */
  reason: Reason | null;
}

/** Reads the fields the screen needs. A missing or wrong field throws `invalid_response`. */
export function parseFeatureDecision(value: unknown): FeatureDecision {
  const envelope = object(value);
  const source = object('message' in envelope ? envelope['message'] : envelope);
  const operations = object(source['operations']);
  const { read, write } = operations;
  const reason = source['read_only_reason'];
  if (typeof read !== 'boolean' || typeof write !== 'boolean') throw new Error('invalid_response');
  if (reason !== null && !REASONS.some((item) => item === reason))
    throw new Error('invalid_response');
  return { read, write, reason: reason as Reason | null };
}

export const ReadOnlyContext = createContext(false);
/** `true` inside a module whose application is read-only. Pages hide their write actions. */
export const useFeatureReadOnly = () => useContext(ReadOnlyContext);
