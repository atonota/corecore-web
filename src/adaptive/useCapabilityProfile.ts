import { useState, useSyncExternalStore } from 'react';

import { createCapabilityStore } from './capabilities';
import type { CapabilityEnvironment, CapabilityProfile } from './types';

export interface UseCapabilityProfileOptions {
  /** Measurement environment, mainly for tests. Read once, when the component mounts. */
  env?: CapabilityEnvironment;
}

/** Current capability profile. A new object arrives only when a value really changes. */
export function useCapabilityProfile(options?: UseCapabilityProfileOptions): CapabilityProfile {
  const [store] = useState(() => createCapabilityStore(options?.env));
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
}
