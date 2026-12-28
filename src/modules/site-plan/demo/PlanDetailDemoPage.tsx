/**
 * Plan detail demo page (AJA-1744). Opens only in the e2e build at `/_demo/plan-detail`.
 * The plans are test data from `plan-fixture.ts`; the cards mark them as sample data.
 */
import { useId, useMemo, useState } from 'react';

import { Select } from '@/components/controls';

import { useModule } from '../../context';
import { useMessage } from '@/app/locale';
import { ModuleProvider } from '../../runtime';
import { PlanComparison, PlanDetail } from '../PlanDetail';
import { PlanMarketView } from '../PlanMarket';
import { LONG_ERROR, TEST_PLANS } from '../plan-fixture';
import { DEMO_MARKETS, demoPlanMarketClient, formatTag } from './plan-market-fixture';

/** CW-P29: one market at a time. The fake client stands in for the server's method list. */
function MarketDemo() {
  const m = useMessage();
  const outer = useModule();
  const id = useId();
  const [code, setCode] = useState(DEMO_MARKETS[0]?.code ?? 'CH');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const market = DEMO_MARKETS.find((item) => item.code === code) ?? DEMO_MARKETS[0];
  const environment = useMemo(
    () => ({
      tenant: outer?.tenant ?? 'example',
      user: outer?.user ?? 'example-user',
      mode: 'example' as const,
      locale: outer?.locale ?? 'tr',
      client: { planMarket: () => Promise.resolve(demoPlanMarketClient) },
    }),
    [outer?.tenant, outer?.user, outer?.locale],
  );
  if (!market) return null;
  return (
    <div id="plan-market-slot" className="module-stack">
      <label htmlFor={`${id}-market`}>{m('modules.plan.demoMarket')}</label>
      <Select
        id={`${id}-market`}
        data-testid="market-select"
        value={code}
        options={DEMO_MARKETS.map((item) => ({ value: item.code, label: item.code }))}
        onChange={(value: string) => setCode(value)}
      />
      <ModuleProvider value={environment}>
        <PlanMarketView
          market={market.code}
          formatLocale={formatTag(market)}
          plans={[market.plan]}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      </ModuleProvider>
    </div>
  );
}

export default function PlanDetailDemoPage() {
  const m = useMessage();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [errorPlan] = TEST_PLANS;
  return (
    // The shell's page contract: `.shell-body` scrolls in the wide layout.
    <div className="shell-page">
      <div className="shell-body module-stack plan-demo">
        <h1>{m('modules.plan.demoTitle')}</h1>
        <div id="plan-slot">
          <PlanComparison plans={TEST_PLANS} selectedId={selectedId} onSelect={setSelectedId} />
        </div>
        <p>
          {m('modules.plan.demoSelectedId')}{' '}
          <output data-testid="selected-plan-id">{selectedId ?? ''}</output>
        </p>
        <MarketDemo />
        {errorPlan && (
          <div id="plan-error-slot">
            <PlanDetail
              plan={errorPlan}
              selected={false}
              onSelect={() => undefined}
              error={LONG_ERROR}
            />
          </div>
        )}
      </div>
    </div>
  );
}
