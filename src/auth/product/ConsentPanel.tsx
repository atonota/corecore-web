// Measurement consent on the product page (CW-P43). The visitor chooses each vendor separately.
// Only vendors with settings are shown. Without settings the panel is not drawn.
// The choice is saved at once. Withdrawing closes the vendor connection on this page and in other tabs.
import { useEffect, useId, useState, type FormEvent } from 'react';

import {
  hasConsentDecision,
  readConsent,
  saveConsent,
  subscribeConsent,
  vendorAdapters,
  type AnalyticsSettings,
  type ConsentChoices,
} from '@/analytics';

import messages from './messages.json';

const text = messages.tr.consent;

type Status = 'idle' | 'some' | 'none';

function statusOf(choices: ConsentChoices): Status {
  if (!hasConsentDecision()) return 'idle';
  return Object.values(choices).some(Boolean) ? 'some' : 'none';
}

export function ConsentPanel({ settings }: { settings: AnalyticsSettings }) {
  const id = useId();
  const vendors = vendorAdapters.filter(
    (a) => settings[a.settingsKey] !== undefined && a.surfaces.includes('public'),
  );
  const [choices, setChoices] = useState<ConsentChoices>(readConsent);
  const [status, setStatus] = useState<Status>(() => statusOf(readConsent()));

  // Another tab can change the choice. The panel shows the stored choice.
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

  // The screen choice differs from the stored one: the old choice still applies.
  const stored = readConsent();
  const unsaved = vendors.some((v) => (choices[v.id] === true) !== (stored[v.id] === true));

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: ConsentChoices = {};
    for (const v of vendors) next[v.id] = choices[v.id] === true;
    saveConsent(next);
  };
  // Rejecting is also the withdrawal: every vendor becomes `false` and open connections close.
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
          {vendors.map((v) => {
            const vendor = text.vendors[v.id];
            const input = `${id}-${v.id}`;
            return (
              <div key={v.id} className="product-consent-item">
                <input
                  id={input}
                  type="checkbox"
                  className="product-consent-check"
                  checked={choices[v.id] === true}
                  aria-describedby={`${input}-body`}
                  onChange={(e) => setChoices((c) => ({ ...c, [v.id]: e.target.checked }))}
                />
                <label htmlFor={input} className="product-consent-label">
                  {vendor.name}
                </label>
                <p id={`${input}-body`} className="product-text product-consent-body">
                  {vendor.body}
                </p>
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
