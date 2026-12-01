/**
 * Plan price with its tax status (AJA-1761).
 * The screen takes every amount from the server (`TaxResult`). It never calculates tax.
 * An unknown tax is never shown as zero. The screen shows the net price, the status text and the next step.
 * The layout of the price screen belongs to AJA-1734. This component carries only the four parts and the next step.
 */
import { useId } from 'react';

import { useFormat, useLanguage } from '@/app/locale';

import { taxMessages } from './messages';
import type { Money, TaxLine, TaxResult } from './tax-result';
import './plan-price.css';

const UNKNOWN = new Set(['service_unavailable', 'not_calculated']);

/** The status the card shows. `mixed` means the lines have different known statuses. */
type CardStatus = TaxLine['tax_status'] | 'mixed';

/**
 * The line whose status describes the whole price.
 * A service outage wins over a missing calculation. Both win over known statuses.
 * Known statuses: when any line is calculated, the total tax describes the price.
 * Other different known statuses give `mixed`. The order of the lines never changes the result.
 */
function leadingStatus(result: TaxResult): { status: CardStatus; line?: TaxLine } {
  const { lines } = result;
  const line =
    lines.find((l) => l.tax_status === 'service_unavailable') ??
    lines.find((l) => l.tax_status === 'not_calculated') ??
    lines.find((l) => l.tax_status === 'calculated');
  if (line) return { status: line.tax_status, line };
  const first = lines[0];
  if (!first) return { status: 'not_calculated' };
  if (lines.every((l) => l.tax_status === first.tax_status)) {
    return { status: first.tax_status, line: first };
  }
  return { status: 'mixed' };
}

export interface PlanPriceProps {
  planName: string;
  /** Billing unit from the plan data. Example: "per month". */
  unit: string;
  result: TaxResult;
}

export function PlanPrice({ planName, unit, result }: PlanPriceProps) {
  const id = useId();
  const format = useFormat();
  const copy = taxMessages[useLanguage()];
  const leading = leadingStatus(result);
  const { line } = leading;
  // The price and the text come from one status. A known status without the gross total,
  // or "calculated" without the tax total, is shown as "not calculated" with the net price.
  const incomplete =
    !UNKNOWN.has(leading.status) &&
    (!result.totals.gross || (leading.status === 'calculated' && !result.totals.tax));
  const status: CardStatus = incomplete ? 'not_calculated' : leading.status;
  const unknown = UNKNOWN.has(status);

  // The amount is decimal text. Intl.NumberFormat formats decimal strings exactly (ECMA-402),
  // so no float conversion happens. The TypeScript lib in use types only numbers.
  const money = (amount: Money) =>
    new Intl.NumberFormat(format.intl, { style: 'currency', currency: amount.currency }).format(
      amount.value as unknown as number,
    );

  const price = !unknown && result.totals.gross ? result.totals.gross : result.totals.net;
  const taxText = copy.status[status].replace(
    '{tax}',
    result.totals.tax ? money(result.totals.tax) : '',
  );
  // A reason code of a known status has no step. Then the general "check again" step is shown.
  const nextStep = unknown
    ? ((line && copy.step[line.reason_code]) ?? copy.step.TAX_SERVICE_UNAVAILABLE)
    : undefined;

  return (
    <section
      className="plan-price"
      aria-labelledby={id}
      data-testid={`plan-price-${status}`}
      data-tax-status={status}
    >
      <h3 id={id} className="plan-price-name" data-testid="plan-price-name">
        {planName}
      </h3>
      <p className="plan-price-line">
        <span className="plan-price-amount" data-testid="plan-price-amount">
          {money(price)}
        </span>{' '}
        <span className="plan-price-unit" data-testid="plan-price-unit">
          {unit}
        </span>
      </p>
      <p className="plan-price-tax" data-testid="plan-price-tax">
        {taxText}
      </p>
      {nextStep && (
        <p className="plan-price-step" data-testid="plan-price-next-step">
          {nextStep}
        </p>
      )}
    </section>
  );
}
