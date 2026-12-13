/**
 * The gate of a module page with a feature flag (G-106). The rules are in `feature-flag.ts`.
 * This file only arranges the screen. The server still checks every request.
 */
import { Alert } from 'antd';
import { useCallback, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useModule } from './context';
import { useRead } from './data';
import { parseFeatureDecision, ReadOnlyContext, UPGRADE_PATH, type Reason } from './feature-flag';
import { useCopy } from './messages';
import type { FeatureFlag } from './registry';

function UpgradeCall({ reason, closed }: { reason: Reason | null; closed: boolean }) {
  const copy = useCopy();
  const text = {
    trial_ended: copy.featureTrialEnded,
    plan: copy.featurePlan,
    suspended: copy.featureSuspended,
  };
  return (
    <Alert
      type="warning"
      message={reason ? text[reason] : closed ? copy.featureClosed : copy.featurePlan}
      action={
        <Link className="ant-btn" data-hit-target to={UPGRADE_PATH}>
          {copy.featureUpgrade}
        </Link>
      }
    />
  );
}

export function FeatureGate({ flag, children }: { flag: FeatureFlag; children: ReactNode }) {
  const env = useModule();
  const copy = useCopy();
  const get = env?.client?.getFeatureDecision;
  const { app, feature } = flag;
  const load = useCallback(
    async (signal: AbortSignal) => parseFeatureDecision(await get?.({ app, feature }, { signal })),
    [get, app, feature],
  );
  const { state } = useRead(get ? load : null, `feature:${app}:${feature}`);
  if (state.status === 'loading') return <p role="status">{copy.loading}</p>;
  // No answer means no screen decision. Example: a site without a subscription setting answers 403.
  if (state.status !== 'ready') return children;
  const { read, write, reason } = state.data;
  if (write) return children;
  const open = read && flag.operation !== 'write';
  return (
    <div className="module-stack">
      <UpgradeCall reason={reason} closed={!read} />
      {open && <ReadOnlyContext.Provider value={true}>{children}</ReadOnlyContext.Provider>}
    </div>
  );
}
