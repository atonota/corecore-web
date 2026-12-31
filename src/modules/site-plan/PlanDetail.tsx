/**
 * Plan detail (AJA-1744). Design: AJA-1743, the reading order of plan detail in a narrow space.
 *
 * Reading order at every width: name, distinguishing detail, price, select button, other features.
 * The card decides its layout from its own width (container query), not from the screen width.
 * The selection reports the stable plan identity. The display name never stands in for it.
 */
import { Alert } from 'antd';
import { useId, useState } from 'react';

import { useFormat, useMessage } from '@/app/locale';
import { Button } from '@/components/controls';

import type { PlanDetailData, PlanFeatureValue } from './plan-types';
import './plan-detail.css';

/** In a narrow space only the first features are shown. The rest open with a real button. */
export const VISIBLE_FEATURES = 3;

type Format = ReturnType<typeof useFormat>;

/** Unit formatting falls back to "<number> <unit>" if `Intl` does not know the unit. */
function unit(
  format: Format,
  amount: number,
  name: string,
  options: Intl.NumberFormatOptions = {},
) {
  try {
    return format.number(amount, { ...options, style: 'unit', unit: name });
  } catch {
    return `${format.number(amount, options)} ${name}`;
  }
}

function FeatureValue({
  value,
  featureKey,
  format,
}: {
  value: PlanFeatureValue;
  featureKey: string;
  format: Format;
}) {
  if (value.kind === 'text') return <>{value.text}</>;
  if (value.kind === 'quantity')
    return (
      <span className="plan-nowrap" translate="no">
        {unit(format, value.amount, value.unit)}
      </span>
    );
  // The minus sign, both ends and the unit stay on one line. Example: "-20 … +60°C".
  const signed: Intl.NumberFormatOptions = { signDisplay: 'exceptZero' };
  return (
    // Numbers and a unit from `Intl`, not translatable copy.
    <span className="plan-nowrap" translate="no" data-testid={`plan-range-${featureKey}`}>
      {format.number(value.min, signed)} … {unit(format, value.max, value.unit, signed)}
    </span>
  );
}

/** Name without its distinguishing last part. The last part is written on its own line. */
function baseName(plan: PlanDetailData) {
  return plan.name.endsWith(plan.variant)
    ? plan.name.slice(0, plan.name.length - plan.variant.length).trimEnd()
    : plan.name;
}

export interface PlanDetailProps {
  plan: PlanDetailData;
  selected: boolean;
  /** Called with the plan identity, never with the display name. */
  onSelect: (planId: string) => void;
  /** Error from the last selection attempt. Shown in full below the select button. */
  error?: string | undefined;
  /**
   * Format tag of the market, for example `de-CH` (CW-P29). It comes from the server's locale data.
   * Without it the price uses the UI language's format.
   */
  formatLocale?: string | undefined;
}

export function PlanDetail({ plan, selected, onSelect, error, formatLocale }: PlanDetailProps) {
  const m = useMessage();
  const format = useFormat();
  const id = useId();
  const titleId = `${id}-title`;
  const selectId = `${id}-select`;
  const errorId = `${id}-error`;
  const listId = `${id}-features`;
  const [expanded, setExpanded] = useState(false);
  const base = baseName(plan);
  const extra = plan.features.length > VISIBLE_FEATURES;
  const features = expanded ? plan.features : plan.features.slice(0, VISIBLE_FEATURES);
  // The billing line appears only when the billing currency differs from the display currency.
  const billing =
    plan.price.billing && plan.price.billing.currency !== plan.price.currency
      ? plan.price.billing
      : undefined;
  const tax =
    plan.tax === 'included'
      ? m('modules.plan.taxIncluded')
      : plan.tax === 'excluded'
        ? m('modules.plan.taxExcluded')
        : m('modules.plan.taxUnknown');

  return (
    <article
      className="plan-card"
      aria-labelledby={titleId}
      data-plan-id={plan.id}
      data-selected={selected || undefined}
    >
      <div className="plan-card__grid">
        <header className="plan-card__header">
          <h3 id={titleId} className="plan-card__title" lang={plan.nameLang}>
            {base && base !== plan.name && (
              <>
                <span className="plan-card__base">{base}</span>{' '}
              </>
            )}
            <span className="plan-card__variant">{plan.variant}</span>
          </h3>
          {(selected || plan.sample) && (
            <p className="plan-card__tags">
              {selected && <span className="plan-card__tag">{m('modules.plan.selected')}</span>}
              {plan.sample && <span className="plan-card__tag">{m('modules.plan.sample')}</span>}
            </p>
          )}
        </header>
        <div className="plan-card__main">
          {plan.summary && <p className="plan-card__summary">{plan.summary}</p>}
          <p className="plan-card__price" data-testid="plan-price">
            <span
              className="plan-card__amount"
              data-testid="plan-display-amount"
              data-currency={plan.price.currency}
              translate="no"
            >
              {format.money(plan.price.amount, plan.price.currency, formatLocale)}
            </span>{' '}
            <span>
              {plan.price.period === 'year'
                ? m('modules.plan.perYear')
                : m('modules.plan.perMonth')}
            </span>
          </p>
          {billing && (
            // The billing amount comes from the server. The screen never converts it.
            <p className="plan-card__billing" data-testid="plan-billing-price">
              {m('modules.plan.billingAmount')}{' '}
              <span
                className="plan-card__billing-amount"
                data-testid="plan-billing-amount"
                data-currency={billing.currency}
                translate="no"
              >
                {format.money(billing.amount, billing.currency, formatLocale)}
              </span>{' '}
              <span>
                {plan.price.period === 'year'
                  ? m('modules.plan.perYear')
                  : m('modules.plan.perMonth')}
              </span>
            </p>
          )}
          <p className="plan-card__tax">{tax}</p>
          <Button
            className="plan-card__select"
            type={selected ? 'default' : 'primary'}
            aria-pressed={selected}
            aria-labelledby={`${selectId} ${titleId}`}
            aria-describedby={error ? errorId : undefined}
            onClick={() => onSelect(plan.id)}
          >
            <span id={selectId}>{m('modules.plan.select')}</span>
          </Button>
          {error && (
            <Alert id={errorId} className="plan-card__error" type="error" message={error} />
          )}
        </div>
        {/* A plan without features (Press panel plans, CW-P35) has no empty features region. */}
        {plan.features.length > 0 && (
          <section className="plan-card__features" aria-label={m('modules.plan.features')}>
            <dl id={listId} className="plan-card__list">
              {features.map((feature) => (
                <div key={feature.key} className="plan-feature">
                  <dt lang={feature.lang}>{feature.label}</dt>
                  <dd>
                    <FeatureValue value={feature.value} featureKey={feature.key} format={format} />
                  </dd>
                </div>
              ))}
            </dl>
            {extra && (
              <Button
                className="plan-card__toggle"
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() => setExpanded((open) => !open)}
              >
                {expanded ? m('modules.plan.showFewerFeatures') : m('modules.plan.showAllFeatures')}
              </Button>
            )}
          </section>
        )}
      </div>
    </article>
  );
}

export interface PlanComparisonProps {
  plans: readonly PlanDetailData[];
  /** Identity of the selected plan. */
  selectedId: string | null;
  onSelect: (planId: string) => void;
  /** Errors by plan identity. */
  errors?: Readonly<Record<string, string>>;
  /** Format tag of the market, for example `de-CH` (CW-P29). */
  formatLocale?: string | undefined;
}

/** Plans side by side when there is room, one below the other when there is not. */
export function PlanComparison({
  plans,
  selectedId,
  onSelect,
  errors,
  formatLocale,
}: PlanComparisonProps) {
  return (
    <div className="plan-comparison">
      {plans.map((plan) => (
        <PlanDetail
          key={plan.id}
          plan={plan}
          selected={plan.id === selectedId}
          onSelect={onSelect}
          error={errors?.[plan.id]}
          formatLocale={formatLocale}
        />
      ))}
    </div>
  );
}

/**
 * Place of the plan detail on the "Site and plan" page.
 * Plans come from Press (`get_panel_plans`, CW-P35). Without data the slot keeps the
 * "not available" text. Test data is never shown here.
 */
export function PlanSlot({
  plans,
  selectedId,
  onSelect,
  formatLocale,
}: {
  plans: readonly PlanDetailData[] | undefined;
  /** Identity of the plan the person chose. */
  selectedId: string | null;
  onSelect: (planId: string) => void;
  /** Format tag of the active language, for example `ru-RU`. */
  formatLocale?: string | undefined;
}) {
  const m = useMessage();
  if (!plans?.length) return <p>{m('modules.common.plansUnavailable')}</p>;
  return (
    <PlanComparison
      plans={plans}
      selectedId={selectedId}
      onSelect={onSelect}
      formatLocale={formatLocale}
    />
  );
}
