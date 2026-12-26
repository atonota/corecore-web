/**
 * Billing demo page (AJA-1785). Opens at `/_demo/billing` in the e2e build only.
 * The fake client writes its requests to the `window.__billingRequests` list. The test reads this list.
 * `?tax=unavailable` shows the state where the tax service is down.
 */
import { useMemo, useState } from 'react';

import { Button } from '@/components/controls';

import { ModuleProvider } from '../../runtime';
import type {
  PaymentClient,
  PaymentSummary,
  BillingClient,
  TaxIdResult,
  TermsLocale,
  TermsText,
} from '../model';
import BillingPage from '../Page';

/** Sample terms. The version is the same in both languages. */
function sampleTerms(shown: TermsLocale, title: string, body: string): TermsText {
  return { terms_id: 'terms-of-use', terms_version: '2026-11-01', locale: shown, title, body };
}

const TERMS: Record<TermsLocale, TermsText> = {
  en: sampleTerms('en', 'Terms of use', 'You use the service under these terms.'),
  tr: sampleTerms('tr', 'Kullanım koşulları', 'Hizmeti bu koşullarla kullanırsınız.'),
};

interface Recorded {
  method: string;
  body: unknown;
}
declare global {
  interface Window {
    __billingRequests?: Recorded[];
  }
}

function record(method: string, body: unknown) {
  window.__billingRequests ??= [];
  window.__billingRequests.push({ method, body });
}

function fakeClient(tax: TaxIdResult): BillingClient {
  return {
    saveBillingDraft: async (input) => {
      record('saveBillingDraft', input);
      return {
        tax_id_check: input.party.tax_id
          ? {
              result: tax,
              checked_at: '2026-11-27T09:30:00Z',
              billing_country: input.billing_address.billing_country,
            }
          : null,
      };
    },
    getTerms: async (_id, locale) => TERMS[locale],
    acceptTerms: async (input) => {
      record('acceptTerms', input);
      return {
        acceptance_id: 'acc-0001',
        ...input,
        user: 'example-sub',
        accepted_at: '2026-11-27T09:30:00Z',
      };
    },
  };
}

export default function BillingDemoPage() {
  const [locale, setLocale] = useState<TermsLocale>('tr');
  const client = useMemo(() => {
    const tax = new URLSearchParams(window.location.search).get('tax');
    const result: TaxIdResult = tax === 'invalid' || tax === 'unavailable' ? tax : 'valid';
    const billing = fakeClient(result);
    const data: PaymentSummary = {
      suspended: new URLSearchParams(window.location.search).has('suspended'),
      cards: [
        { id: 'card-a', last4: '4242', isDefault: true },
        { id: 'card-b', last4: '5678', isDefault: false },
      ],
      credit: 1250,
      currency: 'TRY',
      limitTry: 5000,
      warningTry: 4000,
      transfer: {
        bank: 'Example Bank',
        beneficiary: 'Example',
        iban: 'DEMO',
        reference: 'PRS-4821',
      },
      consents: [
        { kind: 'terms', version: '1', acceptedAt: '2026-11-27T09:30:00Z' },
        { kind: 'privacy', version: '2', acceptedAt: '2026-11-27T09:30:00Z' },
      ],
    };
    const payments: PaymentClient = {
      get_payment_methods: async () => data.cards,
      loadBillingSummary: async () => ({ ...data }),
      remove_payment_method: async (id) => {
        record('remove_payment_method', id);
        data.cards = data.cards.filter((card) => card.id !== id);
      },
      set_as_default: async (id) => {
        record('set_as_default', id);
        data.cards = data.cards.map((card) => ({ ...card, isDefault: card.id === id }));
      },
      saveBudget: async (limitTry, warningTry) => {
        record('saveBudget', { limitTry, warningTry });
        Object.assign(data, { limitTry, warningTry });
      },
      startCardRegistration: async () => {
        record('startCardRegistration', null);
        throw new Error('Offline demo');
      },
    };
    return { payments, billing: () => Promise.resolve(billing) };
  }, []);
  return (
    <div lang={locale}>
      <div className="module-actions" style={{ padding: 'var(--space-md)' }}>
        <Button aria-pressed={locale === 'tr'} onClick={() => setLocale('tr')} lang="tr">
          {/* ui-text-gate: allow sahip=AJA-5185 neden=A language name is written in its own language in every UI language */}
          Türkçe
        </Button>
        <Button aria-pressed={locale === 'en'} onClick={() => setLocale('en')} lang="en">
          {/* ui-text-gate: allow sahip=AJA-5185 neden=A language name is written in its own language in every UI language */}
          English
        </Button>
      </div>
      <ModuleProvider
        value={{ tenant: 'example-site', user: 'example-user', mode: 'example', locale, client }}
      >
        <BillingPage />
      </ModuleProvider>
    </div>
  );
}
