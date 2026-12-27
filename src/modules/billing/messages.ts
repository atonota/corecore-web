/**
 * Screen texts of the billing page (AJA-1785, CW-P17).
 * Country names come from `Intl.DisplayNames`. Field labels follow the server's country format,
 * and the UI language translates them. Error sentences use the backend's English source keys
 * (`platform_core/billing_identity.py`, `MESSAGE_KEYS`).
 */
import { foldCode, useLocale } from '@/app/locale';

import { useModule } from '../context';
import type {
  AddressField,
  CountryBillingFormat,
  FieldErrorKey,
  PartyKind,
  PostalCodeKind,
  RegionKind,
  TaxIdKind,
  TaxIdResult,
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
  languages: Record<'en' | 'tr', string>;
  agree: string;
  accept: string;
  accepting: string;
  accepted: (version: string, language: string) => string;
  acceptFailed: string;
}

const en: BillingCopy = {
  title: 'Billing details',
  intro: 'The billing country sets the address fields. The screen language does not change them.',
  billingSection: 'Billing address',
  partyKind: 'Billing party',
  kinds: { person: 'Person', company: 'Company' },
  name: 'Name or company title',
  nameHelp: 'Write the full name in one field. A one-part name is fine.',
  taxLabels: {
    default: 'Tax number',
    vkn_tckn: 'Tax number (VKN / TCKN)',
    inn: 'INN',
    vat: 'VAT number',
    ein: 'EIN',
    bn: 'BN / GST/HST',
    uid: 'UID',
    mva: 'MVA',
    alv: 'VAT number (ALV)',
    tva: 'VAT number (TVA)',
    ust_idnr: 'USt-IdNr.',
    nif: 'NIF / CIF',
    abn: 'ABN',
  },
  country: 'Country or region',
  countryPlaceholder: 'Choose a country or region',
  subdivisionPlaceholder: 'Choose from the list',
  formatLoading: 'Loading the country format.',
  formatFailed: 'The country format could not be loaded.',
  fields: {
    line1: 'Street address',
    line2: 'Address line 2',
    district: 'District',
    province: 'Province',
    city: 'City',
    region: 'Region',
    postal_code: 'Postal code',
  },
  regionLabels: {
    region: 'Region',
    state: 'State',
    province: 'Province',
  },
  postalCodeLabels: {
    postal_code: 'Postal code',
    zip: 'ZIP code',
  },
  optional: '(optional)',
  save: 'Save draft',
  saving: 'Saving',
  saved: 'The draft was saved.',
  saveFailed: 'The server did not save the draft. Your entries are still in the form. Try again.',
  savedSummary: 'Saved billing party',
  tax: {
    valid: 'The tax number was confirmed.',
    invalid: 'The tax number is wrong. Check the number and save again.',
    unavailable:
      'The tax number could not be checked right now. Your draft was saved. Save it again later to check the number.',
  },
  errors: {
    'Enter the name or the company title.': 'Enter the name or the company title.',
    'Choose the billing country.': 'Choose the billing country.',
    'Enter the street address.': 'Enter the street address.',
    'Enter the second address line.': 'Enter the second address line.',
    'Enter the district.': 'Enter the district.',
    'Enter the province.': 'Enter the province.',
    'Enter the city.': 'Enter the city.',
    'Enter the region.': 'Enter the region.',
    'Enter the postal code.': 'Enter the postal code.',
    'Enter a valid postal code for the selected billing country.':
      'Enter a valid postal code for the selected billing country.',
    'Enter a valid tax number for the selected billing country.':
      'Enter a valid tax number for the selected billing country.',
  },
  termsSection: 'Terms of use',
  termsLoading: 'Loading the terms.',
  termsFailed: 'The terms could not be loaded.',
  retry: 'Try again',
  version: 'Version',
  language: 'Language',
  languages: { en: 'English', tr: 'Turkish' },
  agree: 'I have read the terms and I accept them.',
  accept: 'Accept the terms',
  accepting: 'Accepting',
  accepted: (version, language) =>
    `You accepted version ${version} of the terms. The text was in ${language}.`,
  acceptFailed: 'The acceptance was not recorded. Try again.',
};

const tr: BillingCopy = {
  title: 'Fatura bilgileri',
  intro: 'Adres alanlarını fatura ülkesi belirler. Ekran dili bu alanları değiştirmez.',
  billingSection: 'Fatura adresi',
  partyKind: 'Fatura tarafı',
  kinds: { person: 'Kişi', company: 'Şirket' },
  name: 'Ad ya da şirket unvanı',
  nameHelp: 'Adın tamamını tek alana yazın. Tek parçalı ad da olur.',
  taxLabels: {
    default: 'Vergi numarası',
    vkn_tckn: 'Vergi numarası (VKN / TCKN)',
    inn: 'INN',
    vat: 'KDV numarası (VAT)',
    ein: 'EIN',
    bn: 'BN (GST/HST)',
    uid: 'UID',
    mva: 'MVA',
    alv: 'KDV numarası (ALV)',
    tva: 'KDV numarası (TVA)',
    ust_idnr: 'USt-IdNr.',
    nif: 'NIF / CIF',
    abn: 'ABN',
  },
  country: 'Ülke veya bölge',
  countryPlaceholder: 'Bir ülke veya bölge seçin',
  subdivisionPlaceholder: 'Listeden seçin',
  formatLoading: 'Ülke biçimi yükleniyor.',
  formatFailed: 'Ülke biçimi yüklenemedi.',
  fields: {
    line1: 'Adres',
    line2: 'Adres devamı',
    district: 'İlçe',
    province: 'İl',
    city: 'Şehir',
    region: 'Bölge',
    postal_code: 'Posta kodu',
  },
  regionLabels: {
    region: 'Bölge',
    state: 'Eyalet',
    province: 'Eyalet',
  },
  postalCodeLabels: {
    postal_code: 'Posta kodu',
    zip: 'ZIP kodu',
  },
  optional: '(isteğe bağlı)',
  save: 'Taslağı kaydet',
  saving: 'Kaydediliyor',
  saved: 'Taslak kaydedildi.',
  saveFailed: 'Sunucu taslağı kaydetmedi. Yazdıklarınız formda duruyor. Yeniden deneyin.',
  savedSummary: 'Kaydedilen fatura tarafı',
  tax: {
    valid: 'Vergi numarası doğrulandı.',
    invalid: 'Vergi numarası yanlış. Numarayı denetleyin ve yeniden kaydedin.',
    unavailable:
      'Vergi numarası şu an denetlenemedi. Taslağınız kaydedildi. Numarayı denetlemek için taslağı sonra yeniden kaydedin.',
  },
  errors: {
    'Enter the name or the company title.': 'Adı ya da şirket unvanını yazın.',
    'Choose the billing country.': 'Fatura ülkesini seçin.',
    'Enter the street address.': 'Sokak ve kapı numarasını yazın.',
    'Enter the second address line.': 'Adres devamını yazın.',
    'Enter the district.': 'İlçeyi yazın.',
    'Enter the province.': 'İli yazın.',
    'Enter the city.': 'Şehri yazın.',
    'Enter the region.': 'Bölgeyi yazın.',
    'Enter the postal code.': 'Posta kodunu yazın.',
    'Enter a valid postal code for the selected billing country.':
      'Seçilen ülke için geçerli bir posta kodu yazın.',
    'Enter a valid tax number for the selected billing country.':
      'Seçilen ülke için geçerli bir vergi numarası yazın.',
  },
  termsSection: 'Kullanım koşulları',
  termsLoading: 'Koşullar yükleniyor.',
  termsFailed: 'Koşullar yüklenemedi.',
  retry: 'Yeniden dene',
  version: 'Sürüm',
  language: 'Dil',
  languages: { en: 'İngilizce', tr: 'Türkçe' },
  agree: 'Koşulları okudum ve kabul ediyorum.',
  accept: 'Koşulları kabul et',
  accepting: 'Kabul ediliyor',
  accepted: (version, language) =>
    `Koşulların ${version} sürümünü kabul ettiniz. Metnin dili ${language} idi.`,
  acceptFailed: 'Kabul kaydedilmedi. Yeniden deneyin.',
};

const ru: BillingCopy = {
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
  saveFailed: 'Сервер не сохранил черновик. Введённые данные остались в форме. Повторите попытку.',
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
  languages: { en: 'Английский', tr: 'Турецкий' },
  agree: 'Я прочитал(а) условия и принимаю их.',
  accept: 'Принять условия',
  accepting: 'Принятие',
  accepted: (version, language) =>
    `Вы приняли версию ${version} условий. Язык текста: ${language}.`,
  acceptFailed: 'Принятие не было записано. Повторите попытку.',
};

export const billingMessages: Record<BillingCatalogLanguage, BillingCopy> = { en, tr, ru };

/** Active BCP 47 tag for `Intl.DisplayNames` and catalog resolution. */
export function useBillingDisplayLocale(): string {
  const env = useModule();
  const appLocale = useLocale();
  return env?.languageTag ?? env?.locale ?? appLocale;
}

export function resolveBillingCatalog(tag: string): BillingCatalogLanguage {
  const base = foldCode(tag).split(/[-_]/)[0] ?? '';
  if (base === 'tr' || base === 'ru') return base;
  return 'en';
}

/** The default fallback language is British English (Decision 44). */
export function useBillingCopy(): BillingCopy {
  return billingMessages[resolveBillingCatalog(useBillingDisplayLocale())];
}

/** Localized country or region name from `Intl.DisplayNames`. */
export function countryName(code: string, displayLocale: string): string {
  try {
    return new Intl.DisplayNames([displayLocale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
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
