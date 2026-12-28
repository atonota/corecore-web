import { useEffect, useState } from 'react';
import {
  CONSENT_STORAGE_KEY,
  VENDOR_IDS,
  VENDOR_PURPOSES,
  readConsent,
  saveConsent,
} from '@/analytics/consent';
import { closedPurposes, type ApiClient, type Purposes } from '@/api/client';
import type { ProductTag } from '@/auth/product/path';
import messages from './consent.json';
import './consent.css';

const key = 'consent.visitor.id';
const purposes = Object.keys(closedPurposes) as (keyof Purposes)[];
const all: Purposes = {
  performance: true,
  product_analytics: true,
  advertising_measurement: true,
  personalization: true,
};

/**
 * Turns off the measurement vendors whose purpose is not allowed. The measurement code reads only the
 * browser record, so a refusal must reach it too. An allowed purpose does not turn a vendor on: the
 * person allows each vendor in the measurement panel.
 */
function stopVendors(allowed: Purposes) {
  const current = readConsent();
  const refused = VENDOR_IDS.filter(
    (id) =>
      current[id] === true &&
      !(VENDOR_PURPOSES[id] === 'analytics'
        ? allowed.product_analytics
        : allowed.advertising_measurement),
  );
  if (refused.length === 0) return;
  try {
    saveConsent({ ...current, ...Object.fromEntries(refused.map((id) => [id, false])) });
  } catch {
    // A full store refuses a write but still allows a removal. Without a record no vendor runs.
    try {
      localStorage.removeItem(CONSENT_STORAGE_KEY);
    } catch {
      /* A browser that refuses storage must not block the request to the server. */
    }
  }
}

function visitorId() {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export function Consent({
  request,
  tag,
  visitor = false,
}: {
  request: ApiClient['consent'];
  tag: ProductTag;
  visitor?: boolean;
}) {
  const text = messages[tag];
  const [id, setId] = useState(() => (visitor ? visitorId() : undefined));
  const [values, setValues] = useState(closedPurposes);
  const [expanded, setExpanded] = useState(!visitor);
  const [recorded, setRecorded] = useState(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState<'saved' | 'withdrawn' | 'error'>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void request('read', visitor ? visitorId() : undefined, signal)
      .then((record) => {
        if (signal.aborted) return;
        if (visitor) setId(record.consent_id);
        setRecorded(record.has_record);
        const allowed =
          record.has_record && !record.withdrawn_at ? record.purposes : closedPurposes;
        setValues(allowed);
        // The person may have withdrawn on another device. The saved answer also rules here.
        if (record.has_record) stopVendors(allowed);
      })
      .catch(() => {
        if (!signal.aborted) setNotice('error');
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [request, visitor]);

  async function submit(choice: Purposes | 'withdraw') {
    setBusy(true);
    setNotice(undefined);
    const expected = choice === 'withdraw' ? closedPurposes : choice;
    // Before the request: a refusal stops the measurement even if the server does not answer.
    stopVendors(expected);
    try {
      const result = await request(choice, id);
      if (!result.has_record || purposes.some((p) => result.purposes[p] !== expected[p])) {
        setNotice('error');
        return;
      }
      if (visitor) {
        setId(result.consent_id);
        try {
          localStorage.setItem(key, result.consent_id);
        } catch {
          /* The visitor can still withdraw on this page. */
        }
        setExpanded(false);
      }
      setRecorded(true);
      setValues(result.purposes);
      setNotice(choice === 'withdraw' ? 'withdrawn' : 'saved');
    } catch {
      setNotice('error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section data-consent="" aria-label={text.title} lang={tag} dir="ltr">
      {visitor && !recorded && (
        <>
          <span>{text.question}</span>
          <div className="consent-actions">
            <button type="button" disabled={busy} onClick={() => void submit(all)}>
              {text.accept}
            </button>
            <button type="button" disabled={busy} onClick={() => void submit(closedPurposes)}>
              {text.reject}
            </button>
          </div>
        </>
      )}
      {visitor && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {text.edit}
        </button>
      )}
      {expanded && (
        <>
          <strong>{text.title}</strong>
          <span>{text.required}</span>
          {purposes.map((p) => (
            <label key={p}>
              <input
                type="checkbox"
                checked={values[p]}
                disabled={busy}
                onChange={(event) => {
                  setValues({ ...values, [p]: event.target.checked });
                  setNotice(undefined);
                }}
              />
              {text[p]}
            </label>
          ))}
          <button type="button" disabled={busy} onClick={() => void submit(values)}>
            {text.save}
          </button>
        </>
      )}
      {(!visitor || recorded) && (
        <button type="button" disabled={busy} onClick={() => void submit('withdraw')}>
          {text.withdraw}
        </button>
      )}
      {notice && <span role={notice === 'error' ? 'alert' : 'status'}>{text[notice]}</span>}
    </section>
  );
}
