/**
 * Measurement demo page (`/_demo/olcum`, CW-P44). Included only in `e2e` mode.
 * Calls `usePurchase` with the sanitized route template while displaying a sample document name
 * (`FTR-2026-0044`) on screen to verify that document names never leak into conversion ids.
 */
import { useState } from 'react';

import { usePurchase } from '@/analytics/react';
import { Button } from '@/components/controls';

import './demo.css';
import { demoText } from './messages';

const DEMO_ROUTE_TEMPLATE = '/_demo/olcum';

export default function MeasurementDemoPage() {
  const sendPurchase = usePurchase(DEMO_ROUTE_TEMPLATE);
  const [count, setCount] = useState(0);

  const onTrigger = () => {
    sendPurchase({
      plan: demoText.planValue,
      value: 100,
      currency: 'EUR',
    });
    setCount((c) => c + 1);
  };

  return (
    <div className="shell-page">
      <div className="shell-body olcum-demo">
        <header className="olcum-demo-header">
          <p className="shell-muted">{demoText.sampleBadge}</p>
          <h1>{demoText.title}</h1>
          <p>{demoText.lead}</p>
          <p>{demoText.privacyNote}</p>
        </header>
        <dl className="olcum-demo-list">
          <div className="olcum-demo-row">
            <dt>{demoText.docLabel}</dt>
            <dd>{demoText.docValue}</dd>
          </div>
          <div className="olcum-demo-row">
            <dt>{demoText.planLabel}</dt>
            <dd>{demoText.planValue}</dd>
          </div>
          <div className="olcum-demo-row">
            <dt>{demoText.amountLabel}</dt>
            <dd>{demoText.amountValue}</dd>
          </div>
        </dl>
        <div className="olcum-demo-actions">
          <Button type="primary" onClick={onTrigger}>
            {demoText.trigger}
          </Button>
        </div>
        <p className="olcum-demo-status" role="status">
          {count > 0 ? demoText.sent(count) : demoText.idle}
        </p>
      </div>
    </div>
  );
}
