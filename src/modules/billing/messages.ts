/**
 * Screen texts of the billing page (AJA-1785, CW-P4, CW-P16, CW-P17).
 * English and Turkish texts live in the shared catalogue under the `billing.` prefix, and
 * billing error texts are listed as critical messages (`critical-messages.json`).
 * Russian copy is kept here for 13-market verification until a Russian UI catalogue is opened.
 * Country and language names are not in the catalogue; `Intl.DisplayNames` formats them in the
 * active language. Field labels follow the server's country format, and error sentences match the
 * backend's keys (`platform_core/billing_identity.py`, `MESSAGE_KEYS`).
 */
import { useMemo } from 'react';

import { foldCode, useLocale } from '@/app/locale';
import type { AppLanguage } from '@/app/locale/language';
import { localeBundle } from '@/app/locale/locale-map';
import { hasPseudoLocale, translate, type MessageKey } from '@/app/locale/messages';

import { useModule } from '../context';
import {
  BILLING_COUNTRIES,
  FIELD_ERRORS,
  type AddressField,
  type BillingCountry,
  type CountryBillingFormat,
  type FieldErrorKey,
  type PartyKind,
  type PostalCodeKind,
  type RegionKind,
  type TaxIdKind,
  type TaxIdResult,
} from './model';

export type BillingCatalogLanguage = 'en' | 'tr' | 'ru';

export interface BillingCopy {
  title: string;
  intro: string;
  billingSection: string;
  partyKind: string;
  kinds: Record<PartyKind, string>;
  name: string;
  nameHelp: string;
  taxLabels: Record<TaxIdKind, string>;
  country: string;
  countryPlaceholder: string;
  subdivisionPlaceholder: string;
  formatLoading: string;
  formatFailed: string;
  fields: Record<AddressField, string>;
  regionLabels: Record<RegionKind, string>;
  postalCodeLabels: Record<PostalCodeKind, string>;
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

/** Catalogue key of each tax number label kind. */
const TAX_LABEL_KEYS: Record<TaxIdKind, MessageKey> = {
  default: 'billing.taxLabel.default',
  vkn_tckn: 'billing.taxLabel.vknTckn',
  inn: 'billing.taxLabel.inn',
  vat: 'billing.taxLabel.vat',
  ein: 'billing.taxLabel.ein',
  bn: 'billing.taxLabel.bn',
  uid: 'billing.taxLabel.uid',
  mva: 'billing.taxLabel.mva',
  alv: 'billing.taxLabel.alv',
  tva: 'billing.taxLabel.tva',
  ust_idnr: 'billing.taxLabel.ustIdnr',
  nif: 'billing.taxLabel.nif',
  abn: 'billing.taxLabel.abn',
};

/** Catalogue key of each address field label. */
const FIELD_LABEL_KEYS: Record<AddressField, MessageKey> = {
  line1: 'billing.field.line1',
  line2: 'billing.field.line2',
  district: 'billing.field.district',
  province: 'billing.field.province',
  city: 'billing.field.city',
  region: 'billing.field.region',
  postal_code: 'billing.field.postalCode',
};

/** Catalogue key of each subdivision kind (`Region`, `State`, `Province`). */
const REGION_LABEL_KEYS: Record<RegionKind, MessageKey> = {
  region: 'billing.regionLabel.region',
  state: 'billing.regionLabel.state',
  province: 'billing.regionLabel.province',
};

/** Catalogue key of each postal code kind (`Postal code`, `ZIP code`). */
const POSTAL_CODE_LABEL_KEYS: Record<PostalCodeKind, MessageKey> = {
  postal_code: 'billing.postalCodeLabel.postalCode',
  zip: 'billing.postalCodeLabel.zip',
};

/** Catalogue key of each backend error sentence. */
const ERROR_KEYS: Record<keyof typeof FIELD_ERRORS, MessageKey> = {
  name: 'billing.error.name',
  country: 'billing.error.country',
  line1: 'billing.error.line1',
  line2: 'billing.error.line2',
  district: 'billing.error.district',
  province: 'billing.error.province',
  city: 'billing.error.city',
  region: 'billing.error.region',
  postal_code: 'billing.error.postalCode',
  postal_code_invalid: 'billing.error.postalCodeInvalid',
  tax_id_invalid: 'billing.error.taxIdInvalid',
};

/**
 * The product offers only English and Turkish (`UI_LOCALES`), and only demo pages set
 * `languageTag`. So the Russian copy is reachable only in development, tests and the e2e build.
 * The production bundle drops it (CW-P36 size budget).
 */
const ru: BillingCopy | null =
  import.meta.env.MODE === 'production'
    ? null
    : {
        title: 'Платёжные данные',
        intro: 'Поля адреса зависят от страны плательщика. Язык экрана их не меняет.',
        billingSection: 'Платёжный адрес',
        partyKind: 'Плательщик',
        kinds: { person: 'Частное лицо', company: 'Компания' },
        name: 'Имя или название компании',
        nameHelp: 'Укажите полное имя в одном поле. Однословное имя тоже подходит.',
        taxLabels: {
          default: 'Налоговый номер',
          vkn_tckn: 'Налоговый номер (VKN / TCKN)',
          inn: 'ИНН',
          vat: 'Номер НДС (VAT)',
          ein: 'EIN',
          bn: 'BN (GST/HST)',
          uid: 'UID',
          mva: 'MVA',
          alv: 'Номер НДС (ALV)',
          tva: 'Номер НДС (TVA)',
          ust_idnr: 'USt-IdNr.',
          nif: 'NIF / CIF',
          abn: 'ABN',
        },
        country: 'Страна или регион',
        countryPlaceholder: 'Выберите страну или регион',
        subdivisionPlaceholder: 'Выберите из списка',
        formatLoading: 'Загрузка формата страны.',
        formatFailed: 'Не удалось загрузить формат страны.',
        fields: {
          line1: 'Улица и дом',
          line2: 'Адресная строка 2',
          district: 'Район',
          province: 'Провинция',
          city: 'Город',
          region: 'Регион',
          postal_code: 'Почтовый индекс',
        },
        regionLabels: {
          region: 'Регион',
          state: 'Штат',
          province: 'Провинция',
        },
        postalCodeLabels: {
          postal_code: 'Почтовый индекс',
          zip: 'ZIP-код',
        },
        optional: '(необязательно)',
        save: 'Сохранить черновик',
        saving: 'Сохранение',
        saved: 'Черновик сохранён.',
        saveFailed:
          'Сервер не сохранил черновик. Введённые данные остались в форме. Повторите попытку.',
        savedSummary: 'Сохранённый плательщик',
        tax: {
          valid: 'Налоговый номер подтверждён.',
          invalid: 'Налоговый номер неверен. Проверьте номер и сохраните снова.',
          unavailable:
            'Сейчас проверить налоговый номер не удалось. Черновик сохранён. Сохраните позже для проверки.',
        },
        errors: {
          'Enter the name or the company title.': 'Введите имя или название компании.',
          'Choose the billing country.': 'Выберите страну плательщика.',
          'Enter the street address.': 'Введите улицу и номер дома.',
          'Enter the second address line.': 'Введите вторую строку адреса.',
          'Enter the district.': 'Введите район.',
          'Enter the province.': 'Введите провинцию.',
          'Enter the city.': 'Введите город.',
          'Enter the region.': 'Введите регион.',
          'Enter the postal code.': 'Введите почтовый индекс.',
          'Enter a valid postal code for the selected billing country.':
            'Введите корректный почтовый индекс для выбранной страны.',
          'Enter a valid tax number for the selected billing country.':
            'Введите корректный налоговый номер для выбранной страны.',
        },
        termsSection: 'Условия использования',
        termsLoading: 'Загрузка условий.',
        termsFailed: 'Не удалось загрузить условия.',
        retry: 'Повторить',
        version: 'Версия',
        language: 'Язык',
        termsNeedCountry: 'Выберите страну плательщика, чтобы увидеть условия.',
        otherLanguage: (asked, shown) =>
          `Условия недоступны на языке: ${asked}. Текст ниже на языке: ${shown}.`,
        digestMismatch:
          'Текст на экране не совпадает с опубликованным текстом. Принятие не записано. Загрузите условия снова.',
        reload: 'Загрузить условия снова',
        agree: 'Я прочитал(а) условия и принимаю их.',
        accept: 'Принять условия',
        accepting: 'Принятие',
        accepted: (version, language) =>
          `Вы приняли версию ${version} условий. Язык текста: ${language}.`,
        acceptFailed: 'Принятие не было записано. Повторите попытку.',
      };

function mapKeys<K extends string>(
  keys: Record<K, MessageKey>,
  m: (key: MessageKey) => string,
): Record<K, string> {
  return Object.fromEntries(
    Object.entries<MessageKey>(keys).map(([field, key]) => [field, m(key)]),
  ) as Record<K, string>;
}

/** The page texts in a language. English and Turkish read from the shared catalogue. */
export function billingCopy(language: BillingCatalogLanguage): BillingCopy {
  if (language === 'ru' && ru && !hasPseudoLocale) return ru;
  const appLanguage: AppLanguage = language === 'tr' ? 'tr' : 'en';
  const m = (key: MessageKey, values?: Record<string, string>) =>
    translate(appLanguage, key, values);
  return {
    title: m('billing.title'),
    intro: m('billing.intro'),
    billingSection: m('billing.address.title'),
    partyKind: m('billing.party.label'),
    kinds: { person: m('billing.party.person'), company: m('billing.party.company') },
    name: m('billing.name.label'),
    nameHelp: m('billing.name.help'),
    taxLabels: mapKeys(TAX_LABEL_KEYS, m),
    country: m('billing.country.label'),
    countryPlaceholder: m('billing.country.placeholder'),
    subdivisionPlaceholder: m('billing.subdivision.placeholder'),
    formatLoading: m('billing.format.loading'),
    formatFailed: m('billing.error.formatFailed'),
    fields: mapKeys(FIELD_LABEL_KEYS, m),
    regionLabels: mapKeys(REGION_LABEL_KEYS, m),
    postalCodeLabels: mapKeys(POSTAL_CODE_LABEL_KEYS, m),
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

/** Active BCP 47 tag requested by the UI (for example `de-DE`, `fi-FI`, `ru-RU`, `tr-TR`). */
export function useBillingDisplayLocale(): string {
  const env = useModule();
  const appLocale = useLocale();
  if (env?.languageTag) return env.languageTag;
  if (env?.locale) return localeBundle(env.locale).intl;
  return appLocale;
}

export function resolveBillingCatalog(tag: string): BillingCatalogLanguage {
  const base = foldCode(tag).split(/[-_]/)[0] ?? '';
  if (base === 'tr' || base === 'ru') return base;
  return 'en';
}

/**
 * BCP 47 tag of the active screen catalogue (IC-16). When the requested tag has no UI catalogue yet
 * (such as `de-DE` or `fi-FI`), the screen copy and `Intl.DisplayNames` stay in British English so
 * the form does not mix two languages.
 */
export function useBillingScreenLocale(): string {
  const displayLocale = useBillingDisplayLocale();
  const catalog = resolveBillingCatalog(displayLocale);
  return catalog === 'ru' ? displayLocale : localeBundle(catalog).intl;
}

/** The default fallback language is British English (Decision 44). */
export function useBillingCopy(): BillingCopy {
  const catalog = resolveBillingCatalog(useBillingDisplayLocale());
  return useMemo(() => billingCopy(catalog), [catalog]);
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

/** Localized country or region name from `Intl.DisplayNames`. */
export function countryName(code: string, displayLocale: string): string {
  try {
    return new Intl.DisplayNames([displayLocale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Country names in a language. Example: `DE` is `Almanya` in `tr-TR` and `Germany` in `en-GB`. */
export function countryNames(language: AppLanguage): Record<BillingCountry, string> {
  const intlLocale = localeBundle(language).intl;
  return Object.fromEntries(
    BILLING_COUNTRIES.map((code) => [code, countryName(code, intlLocale)]),
  ) as Record<BillingCountry, string>;
}

/** Localized tax number field label for the selected country (`ABN` for `AU`, `UID` for `CH`, ...). */
export function taxFieldLabel(copy: BillingCopy, format: CountryBillingFormat | null): string {
  const kind = format?.tax_id_rule?.kind ?? 'default';
  return `${copy.taxLabels[kind]} ${copy.optional}`;
}

/** Localized address field label reflecting required status and country terminology (`State`, `ZIP code`). */
export function addressFieldLabel(
  copy: BillingCopy,
  field: AddressField,
  format: CountryBillingFormat,
): string {
  const base =
    field === 'region'
      ? copy.regionLabels[format.region_kind ?? 'region']
      : field === 'postal_code'
        ? copy.postalCodeLabels[format.postal_code_kind ?? 'postal_code']
        : copy.fields[field];
  return format.required.includes(field) ? base : `${base} ${copy.optional}`;
}
