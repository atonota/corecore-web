/**
 * Billing details page (AJA-1785, AJA-1733, CW-P16, CW-P17): 13-market billing address and tax
 * number form driven by the server's country format, plus terms acceptance by billing country and
 * UI language.
 */
import { Alert } from 'antd';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Button, Checkbox, Input, Radio, Select } from '@/components/controls';

import { useMessage } from '@/app/locale';
import { focusIsLost } from '@/components/dialog/focus-return';

import { useModule } from '../context';
import { ModuleFrame, Section } from '../shared';
import { InvoicesSection } from './InvoicesSection';
import { Payments, SuspendedNotice } from './Payments';
import {
  addressFieldLabel,
  countryName,
  languageName,
  taxFieldLabel,
  useBillingCopy,
  useBillingDisplayLocale,
  useBillingScreenLocale,
} from './messages';
import {
  BILLING_COUNTRIES,
  TERMS_ID,
  acceptanceInput,
  buildBillingInput,
  effectiveAddressValue,
  hasSubdivisionSelect,
  shownInOtherLanguage,
  textSha256,
  validateDraft,
  validatePostalCode,
  validateTaxId,
  type AddressField,
  type BillingClient,
  type BillingDetailsClient,
  type BillingDraft,
  type CountryBillingFormat,
  type DraftField,
  type FieldErrorKey,
  type InvoiceClient,
  type PaymentClient,
  type SavedBilling,
  type TermsAcceptance,
  type TermsText,
} from './model';
import './billing.css';

const EMPTY_DRAFT: BillingDraft = { kind: 'person', name: '', taxId: '', country: '', address: {} };

/** Loads the billing client. `failed` means the client code did not download. */
function useBillingClient(attempt: number): BillingClient | null | undefined | 'failed' {
  const load = useModule()?.client?.billing;
  const [loaded, setLoaded] = useState<{ attempt: number; client: BillingClient | 'failed' }>();
  useEffect(() => {
    if (!load) return;
    let live = true;
    load().then(
      (client) => live && setLoaded({ attempt, client }),
      () => live && setLoaded({ attempt, client: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [load, attempt]);
  if (!load) return null;
  return loaded?.attempt === attempt ? loaded.client : undefined;
}

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  required: boolean;
  error: FieldErrorKey | undefined;
  hint?: string;
  onChange: (value: string) => void;
  autoComplete?: string;
}

function TextField({
  id,
  label,
  value,
  required,
  error,
  hint,
  onChange,
  autoComplete,
}: TextFieldProps) {
  const copy = useBillingCopy();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ');
  return (
    <div className="module-stack billing-field">
      <label htmlFor={id}>{label}</label>
      <Input
        id={id}
        value={value}
        autoComplete={autoComplete ?? 'off'}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...(error ? { status: 'error' as const } : {})}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && (
        <p id={hintId} className="billing-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="billing-error">
          {copy.errors[error]}
        </p>
      )}
    </div>
  );
}

interface SelectFieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  options: { value: string; label: string }[];
  required: boolean;
  error: FieldErrorKey | undefined;
  onChange: (value: string) => void;
}

function SelectField({
  id,
  label,
  value,
  placeholder,
  options,
  required,
  error,
  onChange,
}: SelectFieldProps) {
  const copy = useBillingCopy();
  const errorId = `${id}-error`;
  return (
    <div className="module-stack billing-field">
      <label htmlFor={id}>{label}</label>
      <Select<string>
        id={id}
        virtual={false}
        value={value || null}
        placeholder={placeholder}
        options={options}
        aria-required={required || undefined}
        {...(error
          ? {
              status: 'error' as const,
              'aria-invalid': true,
              'aria-describedby': errorId,
            }
          : {})}
        onChange={onChange}
      />
      {error && (
        <p id={errorId} className="billing-error">
          {copy.errors[error]}
        </p>
      )}
    </div>
  );
}

type FormatState =
  { phase: 'loading' } | { phase: 'ready'; format: CountryBillingFormat } | { phase: 'failed' };

type SaveState =
  | { phase: 'idle' }
  | { phase: 'saving' }
  | { phase: 'saved'; result: SavedBilling; name: string; draft: BillingDraft }
  | { phase: 'failed' };

function BillingForm({
  client,
  onCountryChange,
}: {
  client: BillingDetailsClient;
  onCountryChange: (country: string) => void;
}) {
  const copy = useBillingCopy();
  const screenLocale = useBillingScreenLocale();
  const id = useId();
  const [draft, setDraft] = useState<BillingDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<DraftField, FieldErrorKey>>>({});
  const [formatAttempt, setFormatAttempt] = useState(0);
  const formatRequest = `${draft.country}:${formatAttempt}`;
  const [loadedFormat, setLoadedFormat] = useState<{ request: string; state: FormatState }>({
    request: '',
    state: { phase: 'loading' },
  });
  const [saveState, setSave] = useState<SaveState>({ phase: 'idle' });
  // The result belongs to the draft that was sent. After an edit it no longer fits the form.
  const save: SaveState =
    saveState.phase === 'saved' && saveState.draft !== draft ? { phase: 'idle' } : saveState;
  const form = useRef<HTMLFormElement>(null);
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals > 0)
      form.current?.querySelector<HTMLElement>('input[aria-invalid="true"]')?.focus();
  }, [refusals]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  useEffect(() => {
    if (!draft.country) return;
    const controller = new AbortController();
    client.getCountryFormat(draft.country, { signal: controller.signal }).then(
      (format) =>
        !controller.signal.aborted &&
        setLoadedFormat({ request: formatRequest, state: { phase: 'ready', format } }),
      () =>
        !controller.signal.aborted &&
        setLoadedFormat({ request: formatRequest, state: { phase: 'failed' } }),
    );
    return () => controller.abort();
  }, [client, draft.country, formatRequest]);

  const activeFormat: FormatState | null = !draft.country
    ? null
    : loadedFormat.request === formatRequest
      ? loadedFormat.state
      : { phase: 'loading' };
  const readyFormat = activeFormat?.phase === 'ready' ? activeFormat.format : null;

  const countryOptions = useMemo(
    () =>
      BILLING_COUNTRIES.map((code) => ({
        value: code,
        label: countryName(code, screenLocale),
      })),
    [screenLocale],
  );

  const clearFieldError = (field: DraftField) =>
    setErrors((current) => {
      if (!current[field]) return current;
      return Object.fromEntries(
        Object.entries(current).filter(([key]) => key !== field),
      ) as Partial<Record<DraftField, FieldErrorKey>>;
    });

  const setAddress = (field: AddressField, value: string) => {
    setDraft((current) => ({ ...current, address: { ...current.address, [field]: value } }));
    clearFieldError(field);
  };

  const liveTaxError = validateTaxId(draft.taxId, readyFormat);
  const livePostalError = validatePostalCode(draft.address.postal_code, readyFormat);

  const submit = async () => {
    if (save.phase === 'saving' || activeFormat?.phase === 'loading') return;
    if (activeFormat?.phase === 'failed') return;
    const found = validateDraft(draft, readyFormat);
    setErrors(found);
    if (Object.keys(found).length > 0 || !readyFormat) {
      setSave({ phase: 'idle' });
      setRefusals((count) => count + 1);
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setSave({ phase: 'saving' });
    try {
      const result = await client.saveBillingDraft(buildBillingInput(draft, readyFormat), {
        signal: controller.signal,
      });
      if (!controller.signal.aborted)
        setSave({ phase: 'saved', result, name: draft.name.trim(), draft });
    } catch {
      // The draft stays in the form. Nothing is cleared.
      if (!controller.signal.aborted) setSave({ phase: 'failed' });
    }
  };

  const tax = save.phase === 'saved' ? save.result.tax_id_check?.result : undefined;
  return (
    <Section title={copy.billingSection}>
      <form
        ref={form}
        className="module-stack billing-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset className="module-stack billing-field">
          <legend>{copy.partyKind}</legend>
          <Radio.Group
            value={draft.kind}
            onChange={(event) => setDraft((current) => ({ ...current, kind: event.target.value }))}
          >
            <Radio value="person">{copy.kinds.person}</Radio>
            <Radio value="company">{copy.kinds.company}</Radio>
          </Radio.Group>
        </fieldset>
        <TextField
          id={`${id}-name`}
          label={copy.name}
          hint={copy.nameHelp}
          value={draft.name}
          required
          error={errors.name}
          autoComplete={draft.kind === 'company' ? 'organization' : 'name'}
          onChange={(name) => {
            setDraft((current) => ({ ...current, name }));
            clearFieldError('name');
          }}
        />
        <SelectField
          id={`${id}-country`}
          label={copy.country}
          value={draft.country}
          placeholder={copy.countryPlaceholder}
          options={countryOptions}
          required
          error={errors.country}
          onChange={(country) => {
            setDraft((current) => ({ ...current, country }));
            // The terms follow the billing country (CW-P16).
            onCountryChange(country);
            // Errors of the previous country format no longer apply.
            setErrors((current) => (current.name ? { name: current.name } : {}));
          }}
        />
        <TextField
          id={`${id}-tax`}
          label={taxFieldLabel(copy, readyFormat)}
          value={draft.taxId}
          required={false}
          error={liveTaxError ?? errors.taxId}
          onChange={(taxId) => {
            setDraft((current) => ({ ...current, taxId }));
            clearFieldError('taxId');
          }}
        />
        {activeFormat?.phase === 'loading' && <p role="status">{copy.formatLoading}</p>}
        {activeFormat?.phase === 'failed' && (
          <div className="module-stack">
            <Alert role="alert" type="error" message={copy.formatFailed} />
            <div className="module-actions">
              <Button onClick={() => setFormatAttempt((count) => count + 1)}>{copy.retry}</Button>
            </div>
          </div>
        )}
        {readyFormat?.fields.map((field) => {
          const label = addressFieldLabel(copy, field, readyFormat);
          const required = readyFormat.required.includes(field);
          const value = effectiveAddressValue(field, draft.address[field], readyFormat);
          const fieldError =
            field === 'postal_code' ? (livePostalError ?? errors.postal_code) : errors[field];

          if (hasSubdivisionSelect(field, readyFormat)) {
            return (
              <SelectField
                key={`${readyFormat.billing_country}-${field}`}
                id={`${id}-${field}`}
                label={label}
                value={value}
                placeholder={copy.subdivisionPlaceholder}
                options={readyFormat.subdivisions.map((item) => ({
                  value: item.code,
                  label: item.name,
                }))}
                required={required}
                error={fieldError}
                onChange={(nextValue) => setAddress(field, nextValue)}
              />
            );
          }

          return (
            <TextField
              key={`${readyFormat.billing_country}-${field}`}
              id={`${id}-${field}`}
              label={label}
              value={value}
              required={required}
              error={fieldError}
              onChange={(nextValue) => setAddress(field, nextValue)}
            />
          );
        })}
        <div className="module-actions">
          <Button
            type="primary"
            htmlType="submit"
            disabled={activeFormat?.phase === 'loading' || activeFormat?.phase === 'failed'}
            loading={save.phase === 'saving'}
            aria-busy={save.phase === 'saving' || undefined}
          >
            {save.phase === 'saving' ? copy.saving : copy.save}
          </Button>
        </div>
        {save.phase === 'failed' && <Alert role="alert" type="error" message={copy.saveFailed} />}
        {save.phase === 'saved' && (
          <div className="module-stack">
            {tax === 'invalid' ? (
              <Alert role="alert" type="error" message={copy.tax.invalid} />
            ) : tax === 'unavailable' ? (
              // Not an error: nothing is known about the number. The draft was saved.
              <Alert role="status" type="warning" message={copy.tax.unavailable} />
            ) : (
              <Alert
                role="status"
                type="success"
                message={tax === 'valid' ? `${copy.saved} ${copy.tax.valid}` : copy.saved}
              />
            )}
            <dl className="billing-summary">
              <div>
                <dt>{copy.savedSummary}</dt>
                <dd>{save.name}</dd>
              </div>
            </dl>
          </div>
        )}
      </form>
    </Section>
  );
}

type TermsState = { phase: 'loading' } | { phase: 'ready'; text: TermsText } | { phase: 'failed' };

type AcceptState =
  | { phase: 'idle' }
  | { phase: 'sending' }
  | { phase: 'done'; record: TermsAcceptance }
  | { phase: 'mismatch' }
  | { phase: 'failed' };

/** One shown text: country, language, version and the server digest. A new text has a new key. */
function textKey(text: TermsText): string {
  return [text.jurisdiction, text.locale, text.terms_version, text.text_sha256].join(':');
}

/**
 * Terms of the billing country in the UI language (CW-P16). The server picks the text. If the
 * country has no text in the UI language, the screen says which language it shows.
 * The acceptance carries the SHA-256 digest of the text drawn on the screen.
 */
function TermsPanel({ client, country }: { client: BillingDetailsClient; country: string }) {
  const copy = useBillingCopy();
  const asked = useBillingDisplayLocale();
  const screenLanguage = useBillingScreenLocale();
  const id = useId();
  const [attempt, setAttempt] = useState(0);
  const request = `${country}:${asked}:${attempt}`;
  // The loaded text belongs to one country and one language. A new request hides the old text at
  // once, so the old text can no longer be accepted.
  // `load` counts the answers. Every answer is a new showing, even with the same text.
  const [loaded, setLoaded] = useState<{ request: string; load: number; state: TermsState }>({
    request: '',
    load: 0,
    state: { phase: 'loading' },
  });
  const loads = useRef(0);
  const terms: TermsState = loaded.request === request ? loaded.state : { phase: 'loading' };
  const shownKey = terms.phase === 'ready' ? `${loaded.load}|${textKey(terms.text)}` : null;
  // The tick and the acceptance belong to one showing of one text. A new showing needs both
  // again. Example: the user goes from DE to GB and back to DE. The DE tick does not come back.
  const [agreedTo, setAgreedTo] = useState<string | null>(null);
  const agreed = shownKey !== null && agreedTo === shownKey;
  const [acceptFor, setAcceptFor] = useState<{ key: string | null; state: AcceptState }>({
    key: null,
    state: { phase: 'idle' },
  });
  const accept: AcceptState = acceptFor.key === shownKey ? acceptFor.state : { phase: 'idle' };
  const body = useRef<HTMLParagraphElement | null>(null);
  // The pressed button leaves the page with its result. The section title takes the lost focus.
  const heading = useRef<HTMLHeadingElement>(null);
  const ended = accept.phase === 'done' || accept.phase === 'mismatch';
  useEffect(() => {
    if (ended && focusIsLost()) heading.current?.focus();
  }, [ended]);
  const loadAgain = () => {
    heading.current?.focus();
    setAttempt((count) => count + 1);
  };
  // The key of the showing on the screen. A pending acceptance checks it before it changes state.
  // A new showing cancels the pending acceptance request of the old one.
  const current = useRef<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    current.current = shownKey;
    return () => {
      current.current = null;
      pending.current?.abort();
      pending.current = null;
    };
  }, [shownKey]);

  useEffect(() => {
    if (!country) return;
    const controller = new AbortController();
    client.getTerms(TERMS_ID, { country, locale: asked }, { signal: controller.signal }).then(
      (text) => {
        if (controller.signal.aborted) return;
        loads.current += 1;
        setLoaded({ request, load: loads.current, state: { phase: 'ready', text } });
      },
      () =>
        !controller.signal.aborted &&
        setLoaded({ request, load: loads.current, state: { phase: 'failed' } }),
    );
    return () => controller.abort();
  }, [client, country, asked, request]);

  const send = useCallback(
    async (shown: TermsText, key: string) => {
      const set = (state: AcceptState) => {
        // A result for an old text is dropped. The new text is on the screen.
        if (current.current === key) setAcceptFor({ key, state });
      };
      set({ phase: 'sending' });
      try {
        // The digest comes from the drawn text, not from the server answer.
        const drawn = body.current?.textContent ?? '';
        const digest = await textSha256(drawn);
        if (digest !== shown.text_sha256) {
          set({ phase: 'mismatch' });
          return;
        }
        if (current.current !== key) return;
        const controller = new AbortController();
        pending.current = controller;
        const record = await client.acceptTerms(acceptanceInput(shown, digest), {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) set({ phase: 'done', record });
      } catch {
        set({ phase: 'failed' });
      }
    },
    [client],
  );

  if (!country) {
    return (
      <Section title={copy.termsSection}>
        <p role="status">{copy.termsNeedCountry}</p>
      </Section>
    );
  }
  return (
    <Section title={copy.termsSection} headingRef={heading}>
      {terms.phase === 'loading' && <p role="status">{copy.termsLoading}</p>}
      {terms.phase === 'failed' && (
        <div className="module-stack">
          <Alert role="alert" type="error" message={copy.termsFailed} />
          <div className="module-actions">
            <Button onClick={loadAgain}>{copy.retry}</Button>
          </div>
        </div>
      )}
      {terms.phase === 'ready' && (
        <div className="module-stack billing-terms">
          {shownInOtherLanguage(asked, terms.text.locale) && (
            <Alert
              role="status"
              type="info"
              message={copy.otherLanguage(
                languageName(asked, screenLanguage),
                languageName(terms.text.locale, screenLanguage),
              )}
            />
          )}
          <dl className="billing-summary">
            <div>
              <dt>{copy.version}</dt>
              <dd>{terms.text.terms_version}</dd>
            </div>
            <div>
              <dt>{copy.language}</dt>
              <dd>{languageName(terms.text.locale, screenLanguage)}</dd>
            </div>
          </dl>
          <p ref={body} className="billing-terms-body" lang={terms.text.locale}>
            {terms.text.text}
          </p>
          {accept.phase === 'done' ? (
            <Alert
              role="status"
              type="success"
              message={copy.accepted(
                accept.record.terms_version,
                languageName(accept.record.shown_locale, screenLanguage),
              )}
            />
          ) : accept.phase === 'mismatch' ? (
            <div className="module-stack">
              <Alert role="alert" type="error" message={copy.digestMismatch} />
              <div className="module-actions">
                <Button onClick={loadAgain}>{copy.reload}</Button>
              </div>
            </div>
          ) : (
            <>
              <Checkbox
                id={`${id}-agree`}
                checked={agreed}
                disabled={accept.phase === 'sending'}
                onChange={(event) => setAgreedTo(event.target.checked ? shownKey : null)}
              >
                {copy.agree}
              </Checkbox>
              <div className="module-actions">
                <Button
                  type="primary"
                  disabled={!agreed}
                  loading={accept.phase === 'sending'}
                  onClick={
                    accept.phase === 'sending'
                      ? undefined
                      : () => shownKey && void send(terms.text, shownKey)
                  }
                >
                  {accept.phase === 'sending' ? copy.accepting : copy.accept}
                </Button>
              </div>
              {accept.phase === 'failed' && (
                <Alert role="alert" type="error" message={copy.acceptFailed} />
              )}
            </>
          )}
        </div>
      )}
    </Section>
  );
}

/** The details form works only with a client that has all details calls. */
function detailsOf(client: BillingClient): BillingDetailsClient | null {
  const { getCountryFormat, saveBillingDraft, getTerms, acceptTerms } = client;
  return getCountryFormat && saveBillingDraft && getTerms && acceptTerms
    ? { getCountryFormat, saveBillingDraft, getTerms, acceptTerms }
    : null;
}

/** The invoices section works only with a client that has all invoice calls (CW-P34). */
function invoicesOf(client: BillingClient): InvoiceClient | null {
  const { listInvoices, upcomingInvoice, invoicePdfUrl, hasBillingAccess } = client;
  return listInvoices && upcomingInvoice && invoicePdfUrl && hasBillingAccess
    ? { listInvoices, upcomingInvoice, invoicePdfUrl, hasBillingAccess }
    : null;
}

/**
 * Until the Press access path is decided, only the demo client has the payment calls (CW-P36).
 * A production build without the live setting has no such client, so it leaves the section out.
 */
// The render checks this constant directly, so the minifier drops the section code too.
const PAYMENTS_BUILT =
  import.meta.env.MODE !== 'production' || import.meta.env.VITE_BILLING_LIVE === 'on';

/**
 * The payment section works only with a client that has the payment calls.
 * `PaymentClient` comes as a whole, so one call stands for all of them.
 */
function paymentsOf(client: BillingClient): PaymentClient | null {
  return client.paymentSummary ? (client as PaymentClient) : null;
}

export default function BillingPage() {
  const copy = useBillingCopy();
  const m = useMessage();
  const [attempt, setAttempt] = useState(0);
  const loaded = useBillingClient(attempt);
  const client = loaded === 'failed' ? null : loaded;
  const details = useMemo(() => (client ? detailsOf(client) : null), [client]);
  const invoices = useMemo(() => (client ? invoicesOf(client) : null), [client]);
  const payments = useMemo(() => (client ? paymentsOf(client) : null), [client]);
  const [suspended, setSuspended] = useState(false);
  const language = useBillingDisplayLocale();
  const [country, setCountry] = useState('');
  return (
    <ModuleFrame title={copy.title}>
      <div className="module-stack billing-page">
        {PAYMENTS_BUILT && payments && suspended && <SuspendedNotice />}
        {loaded === undefined && <p role="status">{m('billing.page.loading')}</p>}
        {/* CW-P34-D: without the live setting there are no invoice calls. No request goes to Press. */}
        {(loaded === null || (client && !invoices)) && (
          <Alert role="status" type="info" message={m('billing.live.off')} />
        )}
        {loaded === 'failed' && (
          <div className="module-stack">
            <Alert role="alert" type="error" message={m('billing.client.failed')} />
            <div className="module-actions">
              <Button onClick={() => setAttempt((n) => n + 1)}>
                {m('billing.invoices.retry.action')}
              </Button>
            </div>
          </div>
        )}
        {invoices && <InvoicesSection client={invoices} />}
        {PAYMENTS_BUILT && payments && <Payments client={payments} onSuspended={setSuspended} />}
        {details && (
          <>
            <p>{copy.intro}</p>
            <BillingForm client={details} onCountryChange={setCountry} />
            <TermsPanel key={`${country}:${language}`} client={details} country={country} />
          </>
        )}
      </div>
    </ModuleFrame>
  );
}
