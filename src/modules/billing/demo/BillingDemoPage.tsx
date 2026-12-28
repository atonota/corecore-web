/**
 * Billing demo page (AJA-1785, CW-P17). Opens at `/_demo/billing` in the e2e build only.
 * The fake client represents CC-P265, CC-P282 and CC-P291 and writes its requests to
 * `window.__billingRequests`.
 * `?tax=unavailable` shows the state where the tax service is down.
 * `?lang=<tag>` opens the page in that BCP 47 language tag (for example `ru-RU`).
 * The page sits in the shell page frame, so the body scrolls on wide screens (CW-P22).
 */
import { useEffect, useMemo, useState } from 'react';

import { FALLBACK_LOCALE, resolveLanguage } from '@/app/locale';
import { preloadBundledCatalogs } from '@/app/locale/messages';
import { Button } from '@/components/controls';

import { ModuleProvider } from '../../runtime';
import type { BillingClient, TaxIdResult, TermsLocale, TermsText } from '../model';
import BillingPage from '../Page';
import { serverCountryFormat } from './fake-billing-server';

const TR_TAG = ['tr', 'TR'].join('-');
const RU_TAG = ['ru', 'RU'].join('-');

// This demo switches the module's language by itself. Both texts are loaded before it opens.
await preloadBundledCatalogs();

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
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [languageTag, setLanguageTag] = useState<string>(params.get('lang') || TR_TAG);
  const locale = resolveLanguage(languageTag);

  useEffect(() => {
    document.documentElement.lang = languageTag;
  }, [languageTag]);

  const client = useMemo(() => {
    const tax = params.get('tax');
    const result: TaxIdResult = tax === 'invalid' || tax === 'unavailable' ? tax : 'valid';
    const billing = fakeClient(result);
    return { billing: () => Promise.resolve(billing) };
  }, [params]);

  // Without the shell page frame the lower part was cut on wide screens (CW-P22).
  return (
    <div className="shell-page" lang={languageTag}>
      <div className="shell-body">
        <div className="module-actions" style={{ padding: 'var(--space-md)' }}>
          <Button
            aria-pressed={languageTag === TR_TAG}
            onClick={() => setLanguageTag(TR_TAG)}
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
          <BillingPage />
        </ModuleProvider>
      </div>
    </div>
  );
}
