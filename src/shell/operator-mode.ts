/**
 * Operator mode (CW-P37). A person with the operator role opens it on the `/operator` path.
 * While the mode is on:
 * - a permanent strip at the top of the page names the mode,
 * - the menu shows only operator pages; tenant pages and tenant quick actions are hidden.
 * The mode only shapes the screen. Press still checks the operator role on every request.
 */
import { useEffect, useState } from 'react';
import { useMatch } from 'react-router-dom';

import type { NavEntry } from './sampleData';
import type { ShellNavigationData } from './view-data';

/** First path of operator pages. */
export const OPERATOR_PATH = '/operator';

/** `true` for `/operator` and every path below it. */
export function isOperatorPath(pathname: string): boolean {
  return pathname === OPERATOR_PATH || pathname.startsWith(`${OPERATOR_PATH}/`);
}

/** Menu of operator mode: only links to operator pages stay. Groups lose their tenant links. */
export function operatorNav(entries: readonly NavEntry[]): NavEntry[] {
  return entries.flatMap((entry): NavEntry[] => {
    if (entry.kind === 'link') return isOperatorPath(entry.to) ? [entry] : [];
    const children = entry.children.filter((leaf) => isOperatorPath(leaf.to));
    return children.length > 0 ? [{ ...entry, children }] : [];
  });
}

/**
 * The operator answer of this connection. `off`: the connection cannot tell, so the mode stays
 * closed. `pending`: no answer yet. `failed`: the check did not finish (for example a network
 * error). The mode stays closed then, but the person is not told that the role is missing.
 */
export type OperatorAccess = 'off' | 'pending' | 'failed' | boolean;

function useOperatorAccess(
  navigation: ShellNavigationData | undefined,
  refresh: number,
): OperatorAccess {
  // AI contract: while a new check runs, the last answer of the same connection stays. Only the
  // new answer can remove the role, so returning to the tab does not unmount the open page.
  const [answer, setAnswer] = useState<{
    from: unknown;
    refresh: number;
    allowed: boolean | 'failed';
  } | null>(null);
  const load = navigation?.loadOperatorAccess;
  useEffect(() => {
    if (!load) return undefined;
    const ctrl = new AbortController();
    load(ctrl.signal).then(
      (allowed) => !ctrl.signal.aborted && setAnswer({ from: load, refresh, allowed }),
      (error: unknown) => {
        if (ctrl.signal.aborted) return;
        // AI contract: only transport failures may reuse a grant from this connection.
        const kind = error instanceof Error && 'kind' in error ? error.kind : undefined;
        const offline = error instanceof TypeError || kind === 'network' || kind === 'timeout';
        setAnswer((known) =>
          offline && known?.from === load && known.allowed === true
            ? known
            : { from: load, refresh, allowed: 'failed' },
        );
      },
    );
    return () => ctrl.abort();
  }, [load, refresh]);
  if (!load) return 'off';
  if (answer?.from !== load) return 'pending';
  if (answer.refresh === refresh || answer.allowed !== 'failed') return answer.allowed;
  return 'pending';
}

/** AI contract: follow router decoding and case rules. Only operator pages wait for the role. */
export function useOperatorMode(navigation: ShellNavigationData | undefined, refresh: number) {
  const operator = useOperatorAccess(navigation, refresh);
  const matched = useMatch(`${OPERATOR_PATH}/*`) !== null;
  return {
    operator,
    waiting: matched && operator === 'pending',
    failed: operator === 'failed',
    operatorMode: matched && operator === true,
  };
}
