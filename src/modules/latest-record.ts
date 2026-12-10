import { useCallback, useState } from 'react';

import { isNotOlder } from '@/api';

/**
 * Holds the record on screen. If a response with an older version arrives, the newer value on screen is kept.
 * Contract section 7: the client does not write a response older than the value on screen.
 */
export function useLatestRecord<T>(initial: T, versionOf: (value: T) => string) {
  const [record, setRecord] = useState(initial);
  const accept = useCallback(
    (next: T) => {
      setRecord((current) => (isNotOlder(versionOf(next), versionOf(current)) ? next : current));
    },
    [versionOf],
  );
  return [record, accept] as const;
}
