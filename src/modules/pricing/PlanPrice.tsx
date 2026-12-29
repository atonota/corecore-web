/**
 * Plan price with its tax status (AJA-1761).
 * The screen takes every amount from the server (`TaxResult`). It never calculates tax.
 * An unknown tax is never shown as zero. The screen shows the net price, the status text and the next step.
 * The layout of the price screen belongs to AJA-1734. This component carries only the four parts and the next step.
 */
import { useId } from 'react';

import { useFormat, useLanguage } from '@/app/locale';

import { taxMessages } from './messages';
import type { Money, TaxLine, TaxReasonCode, TaxResult } from './tax-result';
import './plan-price.css';

const UNKNOWN = new Set(['service_unavailable', 'not_calculated']);

/**
 * Reasons the user can fix, in the order the card writes their steps.
 * The order is fixed, so the order of the lines never changes the steps.
 */
const USER_STEPS: readonly TaxReasonCode[] = [
  'TAX_MISSING_BILLING_COUNTRY',
  'TAX_MISSING_TAX_ID',
  'TAX_UNSUPPORTED_COUNTRY',
];

/** The status the card shows. `mixed` means the lines have different known statuses. */
type CardStatus = TaxLine['tax_status'] | 'mixed';

/**
 * The status that describes the whole price.
 * A service outage wins over a missing calculation. Both win over known statuses.
 * Known statuses: when any line is calculated, the total tax describes the price.
 * Other different known statuses give `mixed`. The order of the lines never changes the result.
 */
function leadingStatus(result: TaxResult): CardStatus {
  const { lines } = result;
  const line =
    lines.find((l) => l.tax_status === 'service_unavailable') ??
    lines.find((l) => l.tax_status === 'not_calculated') ??
    lines.find((l) => l.tax_status === 'calculated');
  if (line) return line.tax_status;
  const first = lines[0];
  if (!first) return 'not_calculated';
  return lines.every((l) => l.tax_status === first.tax_status) ? first.tax_status : 'mixed';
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
  // The price and the text come from one status. A known status without the gross total,
  // or "calculated" without the tax total, is shown as "not calculated" with the net price.
  const incomplete =
    !UNKNOWN.has(leading) &&
    (!result.totals.gross || (leading === 'calculated' && !result.totals.tax));
  const status: CardStatus = incomplete ? 'not_calculated' : leading;
  const unknown = UNKNOWN.has(status);

  // The amount is decimal text. Intl.NumberFormat formats decimal strings exactly (ECMA-402),
  // so no float conversion happens. The TypeScript lib in use types only numbers.
  // The card keeps every decimal digit the server sent. Intl would round "0.004" EUR to "€0.00",
  // and the screen would then show a zero the server never sent. The currency's own digit count
  // is the lower limit, so "100" EUR is still written as "€100.00".
  // The server can send a currency code that is not valid, for example an empty one.
  // Intl then throws a RangeError. The card must still open, so the amount is written
  // without a currency sign. The digits stay the server's digits.
  // Intl keeps a limited count of fraction digits (20 in older engines). Digits past that limit
  // would be rounded or cut. So Intl formats only the whole part, the sign and the currency.
  // The fraction digits are written as the server sent them, at any length.
  const money = (amount: Money) => {
    const plain = /^(-?\d+)(?:\.(\d+))?$/.exec(amount.value);
    const whole = (plain?.[1] ?? amount.value) as unknown as number;
    const sent = plain?.[2] ?? '';
    // Text that is not plain decimal text is left to Intl as before.
    const write = (options: Intl.NumberFormatOptions, usual: number) => {
      if (!plain) return new Intl.NumberFormat(format.intl, options).format(whole);
      const digits = Math.max(usual, sent.length);
      const parts = new Intl.NumberFormat(format.intl, {
        ...options,
        minimumFractionDigits: digits > 0 ? 1 : 0,
        maximumFractionDigits: digits > 0 ? 1 : 0,
      }).formatToParts(whole);
      return parts
        .map((part) => (part.type === 'fraction' ? sent.padEnd(digits, '0') : part.value))
        .join('');
    };
    try {
      const options = { style: 'currency', currency: amount.currency } as const;
      const usual =
        new Intl.NumberFormat(format.intl, options).resolvedOptions().minimumFractionDigits ?? 0;
      return write(options, usual);
    } catch {
      return write({}, 0);
    }
  };

  const price = !unknown && result.totals.gross ? result.totals.gross : result.totals.net;
  const taxText = copy.status[status].replace(
    '{tax}',
    result.totals.tax ? money(result.totals.tax) : '',
  );
  // Every line with an unknown tax gives its step. A service outage on one line must not hide
  // a step the user can do for another line: the tax stays unknown until that step is done.
  // The user's steps come first, the "check again" step comes last. The same text is written once.
  // A reason code without a step gives the general "check again" step.
  const nextSteps: string[] = [];
  if (unknown) {
    const reasons = result.lines.filter((l) => UNKNOWN.has(l.tax_status)).map((l) => l.reason_code);
    const general = copy.step.TAX_SERVICE_UNAVAILABLE;
    const texts = [
      ...USER_STEPS.filter((reason) => reasons.includes(reason)).map((reason) => copy.step[reason]),
      ...reasons
        .filter((reason) => !USER_STEPS.includes(reason))
        .map((r) => copy.step[r] ?? general),
      ...(reasons.length === 0 ? [general] : []),
    ];
    for (const text of texts) {
      if (text && !nextSteps.includes(text)) nextSteps.push(text);
    }
  }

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
      {nextSteps.map((step) => (
        <p key={step} className="plan-price-step" data-testid="plan-price-next-step">
          {step}
        </p>
      ))}
    </section>
  );
}
