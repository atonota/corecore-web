/**
 * Measurement consent section on the product page (CW-P43, CW-P44, G-135).
 * Visitors can toggle an entire purpose (`analytics` or `marketing`) or choose individual vendors.
 * Imports only lightweight consent/settings modules so vendor adapter code stays out of this chunk.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import {
  hasConsentDecision,
  readConsent,
  saveConsent,
  subscribeConsent,
  type ConsentChoices,
  type ConsentPurpose,
} from '@/analytics/consent';
import {
  VENDOR_DESCRIPTORS,
  type AnalyticsSettings,
  type VendorDescriptor,
} from '@/analytics/settings';

import messages from './messages.json';

const PURPOSE_ORDER: readonly ConsentPurpose[] = ['analytics', 'marketing'];

type Status = 'idle' | 'some' | 'none';

function statusOf(choices: ConsentChoices): Status {
  if (!hasConsentDecision()) return 'idle';
  return Object.values(choices).some(Boolean) ? 'some' : 'none';
}

interface PurposeCheckboxProps {
  id: string;
  name: string;
  body: string;
  allChecked: boolean;
  someChecked: boolean;
  onToggle: () => void;
}

function PurposeCheckbox({
  id,
  name,
  body,
  allChecked,
  someChecked,
  onToggle,
}: PurposeCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = someChecked;
  }, [someChecked]);

  return (
    <div className="product-consent-item">
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className="product-consent-check"
        checked={allChecked}
        aria-checked={someChecked ? 'mixed' : allChecked}
        aria-describedby={`${id}-body`}
        onChange={onToggle}
      />
      <label id={`${id}-label`} htmlFor={id} className="product-consent-label">
        {name}
      </label>
      <p id={`${id}-body`} className="product-text product-consent-body">
        {body}
      </p>
    </div>
  );
}

export function ConsentPanel({
  settings,
  text = messages.tr.consent,
}: {
  settings: AnalyticsSettings;
  text?: typeof messages.tr.consent;
}) {
  const id = useId();
  const vendors = VENDOR_DESCRIPTORS.filter(
    (v) => settings[v.settingsKey] !== undefined && v.surfaces.includes('public'),
  );
  const [choices, setChoices] = useState<ConsentChoices>(readConsent);
  const [status, setStatus] = useState<Status>(() => statusOf(readConsent()));

  useEffect(
    () =>
      subscribeConsent(() => {
        const stored = readConsent();
        setChoices(stored);
        setStatus(statusOf(stored));
      }),
    [],
  );

  if (vendors.length === 0) return null;

  const stored = readConsent();
  const unsaved = vendors.some((v) => (choices[v.id] === true) !== (stored[v.id] === true));

  const groups: { purpose: ConsentPurpose; items: VendorDescriptor[] }[] = PURPOSE_ORDER.map(
    (purpose) => ({
      purpose,
      items: vendors.filter((v) => v.purpose === purpose),
    }),
  ).filter((group) => group.items.length > 0);

  const togglePurpose = (items: readonly VendorDescriptor[], allChecked: boolean) => {
    const nextValue = !allChecked;
    setChoices((current) => {
      const next: ConsentChoices = { ...current };
      for (const item of items) next[item.id] = nextValue;
      return next;
    });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: ConsentChoices = {};
    for (const v of vendors) next[v.id] = choices[v.id] === true;
    saveConsent(next);
  };

  const onReject = () => {
    const none: ConsentChoices = {};
    for (const v of vendors) none[v.id] = false;
    saveConsent(none);
  };

  return (
    <section className="product-part product-consent" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="product-heading">
        {text.title}
      </h2>
      <p className="product-text">{text.body}</p>
      <p className="product-text">{text.body_more}</p>
      <form className="product-consent-form" onSubmit={onSubmit}>
        <fieldset className="product-consent-list">
          <legend className="product-consent-legend">{text.legend}</legend>
          {groups.map(({ purpose, items }) => {
            const purposeCopy = text.purposes[purpose];
            const purposeId = `${id}-purpose-${purpose}`;
            const allChecked = items.every((v) => choices[v.id] === true);
            const someChecked = !allChecked && items.some((v) => choices[v.id] === true);
            return (
              <div key={purpose} className="product-consent-group">
                <PurposeCheckbox
                  id={purposeId}
                  name={purposeCopy.name}
                  body={purposeCopy.body}
                  allChecked={allChecked}
                  someChecked={someChecked}
                  onToggle={() => togglePurpose(items, allChecked)}
                />
                <div
                  className="product-consent-sublist"
                  role="group"
                  aria-labelledby={`${purposeId}-label`}
                >
                  {items.map((v) => {
                    const vendor = text.vendors[v.id];
                    const inputId = `${id}-${v.id}`;
                    return (
                      <div key={v.id} className="product-consent-item">
                        <input
                          id={inputId}
                          type="checkbox"
                          className="product-consent-check"
                          checked={choices[v.id] === true}
                          aria-describedby={`${inputId}-body`}
                          onChange={(e) =>
                            setChoices((current) => ({ ...current, [v.id]: e.target.checked }))
                          }
                        />
                        <label htmlFor={inputId} className="product-consent-label">
                          {vendor.name}
                        </label>
                        <p id={`${inputId}-body`} className="product-text product-consent-body">
                          {vendor.body}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </fieldset>
        <div className="product-consent-actions">
          <button type="submit" className="product-button product-button-primary">
            {text.save}
          </button>
          <button type="button" className="product-button" onClick={onReject}>
            {text.reject}
          </button>
        </div>
        <p className="product-text" role="status">
          {unsaved
            ? text.unsaved
            : status === 'some'
              ? text.saved_some
              : status === 'none'
                ? text.saved_none
                : ''}
        </p>
      </form>
    </section>
  );
}
