// CW-P41: the share context. Views give their masked state through `useScreenSharePart`.
import { createContext, useContext, useEffect } from 'react';

import type { SharedListState, SharedRecordState } from './channel';

export interface Parts {
  list?: SharedListState | undefined;
  record?: SharedRecordState | undefined;
}
type Slot = keyof Parts;

export interface ShareContextValue {
  setPart(slot: Slot, part: SharedListState | SharedRecordState | null): void;
}

export const ShareContext = createContext<ShareContextValue | null>(null);

/**
 * Gives the view's masked state to the share. The caller masks the values first.
 * Outside the provider, or while sharing is off, this does nothing.
 */
export function useScreenSharePart(slot: 'list', part: SharedListState | null | undefined): void;
export function useScreenSharePart(
  slot: 'record',
  part: SharedRecordState | null | undefined,
): void;
export function useScreenSharePart(
  slot: Slot,
  part: SharedListState | SharedRecordState | null | undefined,
): void {
  const context = useContext(ShareContext);
  useEffect(() => {
    context?.setPart(slot, part ?? null);
  }, [context, slot, part]);
  useEffect(() => () => context?.setPart(slot, null), [context, slot]);
}

/** True if the share context is present. Views use it to skip building the state. */
export function useScreenShareActive(): boolean {
  return useContext(ShareContext) !== null;
}
