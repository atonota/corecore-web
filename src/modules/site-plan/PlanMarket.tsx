/**
 * Plans and payment methods of one market (CW-P29).
 *
 * - The price uses the display currency. The billing amount stands on its own line when its
 *   currency differs (CC-P288). Both amounts come rounded from the server (CC-P289).
 * - The payment methods come from the server's list in the server's order (CC-P290).
 * - Choosing a method starts no payment. This screen never talks to a payment provider.
 */
import { useEffect, useId, useRef, useState } from 'react';

import { useMessage, type MessageKey } from '@/app/locale';
import { Button, Radio } from '@/components/controls';

import { useModule } from '../context';
import { PlanComparison } from './PlanDetail';
import type { MarketPaymentMethods } from './plan-market';
import type { PlanDetailData } from './plan-types';
import './plan-detail.css';

const PAYMENT_METHOD_KEYS: Readonly<Record<string, MessageKey>> = {
  card: 'modules.plan.paymentMethod.card',
  installment: 'modules.plan.paymentMethod.installment',
  swish: 'modules.plan.paymentMethod.swish',
  twint: 'modules.plan.paymentMethod.twint',
};

type MethodsState =
  | { phase: 'loading'; market: string }
  | { phase: 'failed'; market: string }
  | { phase: 'ready'; market: string; result: MarketPaymentMethods };

/**
 * Reads the methods of the market. Without a client the section is not shown.
 * An answer of another market is never shown: a new market shows the loading text first.
 */
function usePaymentMethods(market: string): { state: MethodsState | undefined; retry: () => void } {
  const load = useModule()?.client?.planMarket;
  const [answer, setAnswer] = useState<MethodsState | undefined>(undefined);
  // Each retry is a new request. The number only restarts the effect.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    load()
      .then((client) => client.listPaymentMethods(market, { signal: controller.signal }))
      .then(
        (result) => {
          if (!controller.signal.aborted) setAnswer({ phase: 'ready', market, result });
        },
        () => {
          if (!controller.signal.aborted) setAnswer({ phase: 'failed', market });
        },
      );
    return () => controller.abort();
  }, [load, market, attempt]);
  const retry = () => {
    setAnswer(undefined);
    setAttempt((count) => count + 1);
  };
  if (!load) return { state: undefined, retry };
  return {
    state: answer && answer.market === market ? answer : { phase: 'loading', market },
    retry,
  };
}

export interface PlanMarketViewProps {
  /** Market code, for example `CH`. */
  market: string;
  /** Format tag of the market, for example `de-CH`. It comes from the server's locale data. */
  formatLocale?: string | undefined;
  plans: readonly PlanDetailData[];
  selectedId: string | null;
  onSelect: (planId: string) => void;
}

export function PlanMarketView({
  market,
  formatLocale,
  plans,
  selectedId,
  onSelect,
}: PlanMarketViewProps) {
  const m = useMessage();
  const id = useId();
  const legendId = `${id}-methods`;
  const helpId = `${id}-methods-help`;
  const { state: methods, retry } = usePaymentMethods(market);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const list = methods?.phase === 'ready' ? methods.result.methods : [];
  const value = list.some((item) => item.method === chosen) ? chosen : undefined;

  return (
    <div className="plan-market module-stack" data-market={market}>
      <PlanComparison
        plans={plans}
        selectedId={selectedId}
        onSelect={onSelect}
        formatLocale={formatLocale}
      />
      {methods && (
        <section className="plan-market__methods" aria-labelledby={legendId}>
          {/* The retry button leaves the screen; focus moves to this heading so it is not lost. */}
          <h3 id={legendId} ref={titleRef} tabIndex={-1} className="plan-market__title">
            {m('modules.plan.paymentMethods')}
          </h3>
          {methods.phase === 'loading' && (
            <p role="status">{m('modules.plan.paymentMethodsLoading')}</p>
          )}
          {methods.phase === 'failed' && (
            <>
              <p role="alert">{m('modules.plan.paymentMethodsFailed')}</p>
              <Button
                className="plan-market__retry"
                onClick={() => {
                  retry();
                  titleRef.current?.focus();
                }}
              >
                {m('modules.plan.paymentMethodsRetry')}
              </Button>
            </>
          )}
          {methods.phase === 'ready' && list.length === 0 && (
            <p>{m('modules.plan.paymentMethodsClosed')}</p>
          )}
          {methods.phase === 'ready' && list.length > 0 && (
            <>
              <p id={helpId} className="plan-market__help">
                {m('modules.plan.paymentMethodsHelp')}
              </p>
              {/* antd draws a plain group; this wrapper names the choice for assistive technology. */}
              <div role="radiogroup" aria-labelledby={legendId} aria-describedby={helpId}>
                <Radio.Group
                  className="plan-market__list"
                  value={value}
                  onChange={(event) => setChosen(String(event.target.value))}
                >
                  {list.map((item) => (
                    <Radio key={item.method} value={item.method} data-provider={item.provider}>
                      {Object.hasOwn(PAYMENT_METHOD_KEYS, item.method) ? (
                        m(PAYMENT_METHOD_KEYS[item.method] as MessageKey)
                      ) : (
                        // An unknown method code is written as the server sent it.
                        <span translate="no">{item.method}</span>
                      )}
                    </Radio>
                  ))}
                </Radio.Group>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
