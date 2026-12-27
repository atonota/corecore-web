/**
 * Screen texts of the billing page (AJA-1785, CW-P4, CW-P16). The text lives in the shared
 * catalogue under the `billing.` prefix. Field labels follow the billing country, the language only
 * translates them. Error sentences match the backend's sentences
 * (`platform_core/translations/tr.csv`), so the screen and the server say the same thing.
 * Error texts are critical messages (`critical-messages.json`).
 * Country and language names are not in the catalogue. `Intl.DisplayNames` writes them in the
 * chosen language.
 */
import { useMemo } from 'react';

import type { AppLanguage } from '@/app/locale/language';
import { localeBundle } from '@/app/locale/locale-map';
import { translate, type MessageKey } from '@/app/locale/messages';

import { useModule } from '../context';
import {
  BILLING_COUNTRIES,
  FIELD_ERRORS,
  type AddressField,
  type BillingCountry,
  type FieldErrorKey,
  type PartyKind,
  type TaxIdResult,
} from './model';

interface BillingCopy {
  title: string;
  intro: string;
  billingSection: string;
  partyKind: string;
  kinds: Record<PartyKind, string>;
  name: string;
  nameHelp: string;
  taxId: string;
  country: string;
  countryPlaceholder: string;
  countries: Record<BillingCountry, string>;
  fields: Record<AddressField, string>;
  optional: string;
  save: string;
  saving: string;
  saved: string;
  saveFailed: string;
  savedSummary: string;
  tax: Record<TaxIdResult, string>;
  errors: Record<FieldErrorKey, string>;
  termsSection: string;
  termsLoading: string;
  termsFailed: string;
  retry: string;
  version: string;
  language: string;
  termsNeedCountry: string;
  /** The country has no text in the asked language. Names come from `Intl.DisplayNames`. */
  otherLanguage: (asked: string, shown: string) => string;
  digestMismatch: string;
  reload: string;
  agree: string;
  accept: string;
  accepting: string;
  accepted: (version: string, language: string) => string;
  acceptFailed: string;
}

/** Catalogue key of each backend error sentence. */
const ERROR_KEYS: Record<keyof typeof FIELD_ERRORS, MessageKey> = {
  name: 'billing.error.name',
  country: 'billing.error.country',
  line1: 'billing.error.line1',
  district: 'billing.error.district',
  province: 'billing.error.province',
  city: 'billing.error.city',
  region: 'billing.error.region',
  postal_code: 'billing.error.postalCode',
};

/** Country names in a language. Example: `DE` is `Almanya` in `tr-TR` and `Germany` in `en-GB`. */
export function countryNames(language: AppLanguage): Record<BillingCountry, string> {
  const names = new Intl.DisplayNames([localeBundle(language).intl], { type: 'region' });
  return Object.fromEntries(
    BILLING_COUNTRIES.map((code) => [code, names.of(code) ?? code]),
  ) as Record<BillingCountry, string>;
}

/** The page texts in a language. */
export function billingCopy(language: AppLanguage): BillingCopy {
  const m = (key: MessageKey, values?: Record<string, string>) => translate(language, key, values);
  return {
    title: m('billing.title'),
    intro: m('billing.intro'),
    billingSection: m('billing.address.title'),
    partyKind: m('billing.party.label'),
    kinds: { person: m('billing.party.person'), company: m('billing.party.company') },
    name: m('billing.name.label'),
    nameHelp: m('billing.name.help'),
    taxId: m('billing.taxId.label'),
    country: m('billing.country.label'),
    countryPlaceholder: m('billing.country.placeholder'),
    countries: countryNames(language),
    fields: {
      line1: m('billing.field.line1'),
      line2: m('billing.field.line2'),
      district: m('billing.field.district'),
      province: m('billing.field.province'),
      city: m('billing.field.city'),
      region: m('billing.field.region'),
      postal_code: m('billing.field.postalCode'),
    },
    optional: m('billing.optional'),
    save: m('billing.save.action'),
    saving: m('billing.save.status.saving'),
    saved: m('billing.save.status.saved'),
    saveFailed: m('billing.error.saveFailed'),
    savedSummary: m('billing.savedSummary'),
    tax: {
      valid: m('billing.tax.valid'),
      invalid: m('billing.error.taxInvalid'),
      unavailable: m('billing.tax.unavailable'),
    },
    errors: Object.fromEntries(
      Object.entries(FIELD_ERRORS).map(([field, sentence]) => [
        sentence,
        m(ERROR_KEYS[field as keyof typeof FIELD_ERRORS]),
      ]),
    ) as Record<FieldErrorKey, string>,
    termsSection: m('billing.terms.title'),
    termsLoading: m('billing.terms.loading'),
    termsFailed: m('billing.error.termsFailed'),
    retry: m('billing.retry.action'),
    version: m('billing.terms.version'),
    language: m('billing.terms.language'),
    termsNeedCountry: m('billing.terms.needCountry'),
    otherLanguage: (asked, shown) => m('billing.terms.otherLanguage', { asked, shown }),
    digestMismatch: m('billing.error.digestMismatch'),
    reload: m('billing.terms.reload.action'),
    agree: m('billing.terms.agree'),
    accept: m('billing.terms.accept.action'),
    accepting: m('billing.terms.accept.status.accepting'),
    accepted: (version, shown) => m('billing.terms.accepted', { version, language: shown }),
    acceptFailed: m('billing.error.acceptFailed'),
  };
}

/** The default language is English (Karar 44). */
export function useBillingCopy(): BillingCopy {
  const language = useModule()?.locale ?? 'en';
  return useMemo(() => billingCopy(language), [language]);
}

/**
 * Name of the base language of a tag in the screen language. Example: `en-GB` gives "English"
 * on an English screen and the Turkish name on a Turkish screen. An unknown tag stays as it is.
 */
export function languageName(tag: string, screenLanguage: string): string {
  const base = tag.split(/[-_]/)[0] ?? tag;
  try {
    return new Intl.DisplayNames(screenLanguage, { type: 'language' }).of(base) ?? tag;
  } catch {
    return tag;
  }
}
