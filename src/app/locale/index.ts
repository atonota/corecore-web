export {
  FALLBACK_LANGUAGE,
  FALLBACK_LOCALE,
  SUPPORTED_LANGUAGES,
  UI_LOCALES,
  catalogLanguage,
  matchLocale,
  openLanguageCodes,
  resolveLanguage,
  resolveLocale,
  type AppLanguage,
  type LocaleTag,
} from './language';
export { localeBundle, type LocaleBundle, type XLocale } from './locale-map';
export {
  createFormatter,
  formatMoney,
  formatPersonName,
  parseDocumentDatetime,
  resolveCountryCode,
  resolvePersonNameOrder,
  type FormatSettings,
  type Formatter,
  type PersonNameOrder,
  type PersonNameParts,
  type PhoneDisplayStyle,
  type PhoneFormatOptions,
  type PhoneRegionRule,
  type ServerNameOrder,
  type SiteFormatting,
} from './format';
export { LanguageProvider } from './LanguageProvider';
export {
  applyDocumentLanguage,
  documentLanguageFromLocale,
  resolveDocumentLanguage,
  type DocumentLanguage,
  type ResolveOptions,
  type TextDirection,
} from './document-language';
export {
  useApplyLocale,
  useContentLang,
  useCatalogSiteUrl,
  useFailedLanguage,
  useFormat,
  useFormatting,
  useLanguage,
  useLocale,
  useLocaleBundle,
  useSetContentLanguage,
  useRequestedLocaleTag,
  useSetCatalogSource,
  useTextReady,
  useSetFormatting,
  useSetLanguage,
  useSetTenantTerms,
  useTenantTerms,
  useTextDirection,
  useTrendColors,
} from './language-context';
export { capitalizeCode, codeMatches, foldCode } from './code';
export { compareText, foldText, textMatches } from './text';
export {
  applyTenantTerms,
  applyTermsToRecord,
  clearCatalogErrors,
  deriveBilingualGlossary,
  formatMessage,
  getActiveTenantTerms,
  getCatalogErrors,
  loadBundledCatalog,
  MessageFormatError,
  readBootTerms,
  syncServerCatalog,
  translate,
  useMessage,
  type CatalogErrorRecord,
  type CatalogRemoteSource,
  type MessageKey,
  type MessageValues,
  type TenantTerms,
  type TermOverride,
} from './messages';
// Types only. The shell imports the hook from its own file, so the entry does not download it.
export type { LanguageChoice, SaveLanguage } from './useLanguageChoice';
export {
  distanceUnit,
  readBootLocale,
  type BootLocale,
  type DistanceUnit,
  type MeasurementSystem,
  type TrendColor,
  type TrendColors,
} from './market';
export {
  contentLangAttribute,
  readContentLanguage,
  readFormatPreferences,
  type FormatPreferences,
  type HourCycle,
  type WeekDay,
} from './preferences';
export { ContentText } from './ContentText';
export type { CountryRules } from './country-formats';
