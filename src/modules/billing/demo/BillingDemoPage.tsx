/**
 * Billing demo page (AJA-1785, CW-P16, CW-P17). Opens at `/_demo/billing` in the e2e build only.
 * The fake client represents CC-P265, CC-P282, CC-P291 and CC-P294 and writes its requests to
 * `window.__billingRequests`.
 * `?tax=unavailable` shows the state where the tax service is down.
 * `?suspended=1` shows a suspended team (CW-P36). The fake payment client stands in for the Press
 * card calls (CC-P206), the spending limit (CC-P217) and the consent records (CC-P214).
 * `?fail=1` makes the payment writes fail.
 * `?lang=<tag>` sets the full BCP 47 UI language tag (for example `fr-CH` or `ru-RU`). The buttons set it too.
 * The page sits in the shell page frame, so the body scrolls on wide screens (CW-P22).
 * `?app=<tag>` sets the language of the shared texts, which the signed-in app takes from the profile.
 *
 * The fake server picks the terms like the backend (CC-P294): the asked language, then its base
 * language, then the fallback text in British English. Sample texts are not legal texts.
 */
import { useEffect, useMemo, useState } from 'react';

import { FALLBACK_LOCALE, LanguageProvider, UI_LOCALES, resolveLanguage } from '@/app/locale';
import { preloadBundledCatalogs } from '@/app/locale/messages';
import { Button } from '@/components/controls';

import { ModuleProvider } from '../../runtime';
import {
  BILLING_COUNTRIES,
  baseLanguage,
  textSha256,
  type BillingClient,
  type PaymentClient,
  type PaymentSummary,
  type StoredCard,
  type TaxIdResult,
  type TermsQuery,
  type TermsText,
} from '../model';
import BillingPage from '../Page';
import { serverCountryFormat } from './fake-billing-server';

const RU_TAG = ['ru', 'RU'].join('-');

// This demo switches the module's language by itself. Both texts are loaded before it opens.
await preloadBundledCatalogs();

const tagOf = (base: string) =>
  UI_LOCALES.find((entry) => baseLanguage(entry.tag) === base)?.tag ?? FALLBACK_LOCALE;
// Sample documents may exist in languages without a UI catalogue.
const GERMAN = ['de', 'DE'].join('-');
const TURKISH = tagOf('tr');

/** Published sample texts: country, language and text. */
const SAMPLES: readonly (readonly [string, string, string])[] = [
  ['TR', baseLanguage(TURKISH), 'Hizmeti bu koşullarla kullanırsınız.'],
  ['TR', FALLBACK_LOCALE, 'You use the service under these terms.'],
  ['DE', GERMAN, 'Sie nutzen den Dienst zu diesen Bedingungen.'],
  ['DE', FALLBACK_LOCALE, 'You use the service under these terms in Germany.'],
  ['GB', FALLBACK_LOCALE, 'You use the service under these terms in the United Kingdom.'],
  ['CH', FALLBACK_LOCALE, 'You use the service under these terms in Switzerland.'],
  ['US', FALLBACK_LOCALE, 'You use the service under these terms in the United States.'],
  ...BILLING_COUNTRIES.filter((code) => !['TR', 'DE', 'GB', 'CH', 'US'].includes(code)).map(
    (code) => [code, FALLBACK_LOCALE, `You use the service under these terms (${code}).`] as const,
  ),
];

async function publish(
  jurisdiction: string,
  shown: string,
  text: string,
  version: string,
): Promise<TermsText> {
  return {
    terms_id: 'terms-of-use',
    terms_version: version,
    jurisdiction,
    locale: shown,
    document_type: 'terms_of_use',
    text,
    text_sha256: await textSha256(text),
  };
}

function pick(query: TermsQuery): readonly [string, string, string] | undefined {
  const tries = [query.locale, baseLanguage(query.locale), FALLBACK_LOCALE];
  for (const tag of tries) {
    const found = SAMPLES.find(([country, shown]) => country === query.country && shown === tag);
    if (found) return found;
  }
  return undefined;
}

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
  const served = new Map<string, TermsText>();
  return {
    getCountryFormat: async (country) => {
      record('getCountryFormat', { billing_country: country });
      return serverCountryFormat(country);
    },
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
    getTerms: async (_id, query) => {
      record('getTerms', query);
      const found = pick(query);
      if (!found) throw new Error('No terms are published for this country.');
      const [country, shown, text] = found;
      const answer = await publish(country, shown, text, '2026-12-01');
      served.set(`${answer.jurisdiction}:${answer.locale}:${answer.terms_version}`, answer);
      return answer;
    },
    acceptTerms: async (input) => {
      record('acceptTerms', input);
      // Like the server: only a published text with the same digest is accepted.
      const text = served.get(`${input.jurisdiction}:${input.shown_locale}:${input.terms_version}`);
      if (!text || text.text_sha256 !== input.text_sha256) throw new Error('422');
      return {
        acceptance_id: 'acc-0001',
        ...input,
        user: 'example-sub',
        accepted_at: '2026-12-26T09:30:00Z',
      };
    },
  };
}

/** Sample payment data. Bank details are placeholders; real ones come from the server. */
function fakePayments(suspended: boolean, fail: boolean): PaymentClient {
  const write = (method: string, body: unknown) => {
    record(method, body);
    if (fail) throw new Error('offline_demo');
  };
  let cards: StoredCard[] = [
    { id: 'card-a', last4: '4242', isDefault: true },
    { id: 'card-b', last4: '5678', isDefault: false },
  ];
  const summary: PaymentSummary = {
    suspended,
    credit: 1250,
    currency: 'TRY',
    limitTry: 5000,
    warningTry: 4000,
    transfer: {
      bank: 'Example Bank',
      beneficiary: 'Example Company',
      iban: 'EXAMPLE-ACCOUNT',
      reference: 'PRS-4821',
    },
    consents: [
      { kind: 'terms', version: '1', acceptedAt: '2026-11-27T09:30:00Z' },
      { kind: 'privacy', version: '2', acceptedAt: '2026-11-27T09:30:00Z' },
    ],
  };
  return {
    listPaymentMethods: async () => cards.map((card) => ({ ...card })),
    paymentSummary: async () => ({ ...summary }),
    setDefaultPaymentMethod: async (id) => {
      write('set_as_default', id);
      cards = cards.map((card) => ({ ...card, isDefault: card.id === id }));
    },
    removePaymentMethod: async (id) => {
      write('remove_payment_method', id);
      cards = cards.filter((card) => card.id !== id);
    },
    saveBudget: async (limitTry, warningTry) => {
      write('saveBudget', { limitTry, warningTry });
      Object.assign(summary, { limitTry, warningTry });
    },
    startCardRegistration: async () => {
      record('startCardRegistration', null);
      throw new Error('offline_demo');
    },
  };
}

export default function BillingDemoPage() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [languageTag, setLanguageTag] = useState<string>(params.get('lang') || TURKISH);
  const locale = resolveLanguage(languageTag);

  useEffect(() => {
    document.documentElement.lang = languageTag;
  }, [languageTag]);

  const client = useMemo(() => {
    const tax = params.get('tax');
    const result: TaxIdResult = tax === 'invalid' || tax === 'unavailable' ? tax : 'valid';
    const billing: BillingClient = {
      ...fakeClient(result),
      ...fakePayments(params.has('suspended'), params.has('fail')),
    };
    return { billing: () => Promise.resolve(billing) };
  }, [params]);

  const app = params.get('app');
  const page = <BillingPage />;
  // Without the shell page frame the lower part was cut on wide screens (CW-P22).
  return (
    <div className="shell-page" lang={languageTag}>
      <div className="shell-body">
        <div className="module-actions" style={{ padding: 'var(--space-md)' }}>
          <Button
            aria-pressed={languageTag === TURKISH}
            onClick={() => setLanguageTag(TURKISH)}
            lang="tr"
          >
            {/* ui-text-gate: allow sahip=AJA-5185 neden=A language name is written in its own language in every UI language */}
            Türkçe
          </Button>
          <Button
            aria-pressed={languageTag === FALLBACK_LOCALE}
            onClick={() => setLanguageTag(FALLBACK_LOCALE)}
            lang="en"
          >
            {/* ui-text-gate: allow sahip=AJA-5185 neden=A language name is written in its own language in every UI language */}
            English (UK)
          </Button>
          <Button
            aria-pressed={languageTag === RU_TAG}
            onClick={() => setLanguageTag(RU_TAG)}
            lang="ru"
          >
            {/* ui-text-gate: allow sahip=AJA-5185 neden=A language name is written in its own language in every UI language */}
            Русский
          </Button>
        </div>
        <ModuleProvider
          value={{
            tenant: 'example-site',
            user: 'example-user',
            mode: 'example',
            locale,
            languageTag,
            client,
          }}
        >
          {app ? <LanguageProvider initialLanguage={app}>{page}</LanguageProvider> : page}
        </ModuleProvider>
      </div>
    </div>
  );
}
