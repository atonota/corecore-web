/**
 * The locale map file. Ant Design and Day.js locale chunks are imported lazily only here (CW-P6).
 * Components get the language from the `useLanguage` and `useLocaleBundle` hooks (IC-12).
 * Only the selected locale's antd and Day.js chunk downloads at runtime.
 * Locales missing in antd (`de_CH`, `en_CA`, `en_AU`, `fr_CH`, `it_CH`) reuse their root language's antd locale.
 */
import type { Locale as AntdLocale } from 'antd/es/locale';
import dayjs from 'dayjs';

import { UI_LOCALES, defaultLocaleOf, type AppLanguage, type LocaleTag } from './language';
import { firstDayOfWeek, type WeekStartDay } from './market';

/**
 * Ant Design X locale object. X 1.6.1 has no locale fields of its own; its components use the antd locale.
 * So the X object is the antd object for the same language. If an X release adds locale fields, add them here.
 */
export type XLocale = AntdLocale;

export interface LocaleBundle {
  /** Ant Design `ConfigProvider` locale object. */
  antd: AntdLocale;
  /** Ant Design X `XProvider` locale object. Merged with the antd fields. */
  x: XLocale;
  /** Day.js locale name. */
  dayjs: string;
  /** Language tag for `Intl` formats. Dates, numbers, currency and lists are formatted with this tag (IC-13). */
  intl: string;
  /** Effective first day of the week (`0` Sunday, `1` Monday, `6` Saturday). */
  weekStart: WeekStartDay;
}

export interface LocaleBundleOptions {
  region?: string | null | undefined;
}

interface LoadedPair {
  antd: AntdLocale;
  dayjsLocale: ILocale;
}

const REGIONAL_DAYJS: ReadonlySet<string> = new Set(
  'en-gb en-ca en-au fr-ca fr-ch de-ch it-ch'.split(' '),
);

function dayjsNameOf(tag: LocaleTag): string {
  const lower = tag.toLowerCase();
  return REGIONAL_DAYJS.has(lower) ? lower : lower.slice(0, 2);
}

/** Unwraps both ESM default exports (Vite browser build) and CJS `__esModule` default exports (Node 24). */
function unwrapAntdLocale(mod: { default: AntdLocale }): AntdLocale {
  const first = mod.default as AntdLocale & { default?: AntdLocale };
  return first.default ?? first;
}

function loadPair(
  antdLoad: Promise<{ default: AntdLocale }>,
  dayjsLoad?: Promise<{ default: ILocale }>,
): Promise<LoadedPair> {
  return Promise.all([antdLoad, dayjsLoad]).then(([antd, dj]) => ({
    antd: unwrapAntdLocale(antd),
    dayjsLocale:
      dj?.default ??
      (dayjs as unknown as { Ls: Record<string, ILocale | undefined> }).Ls['en'] ??
      ({ name: 'en' } as ILocale),
  }));
}

/**
 * Dynamic loaders for each locale tag. Only the requested locale's antd and Day.js modules download.
 * `de-CH` uses `antd/es/locale/de_DE`, `en-CA` and `en-AU` use `antd/es/locale/en_GB`,
 * `fr-CH` uses `antd/es/locale/fr_FR` and `it-CH` uses `antd/es/locale/it_IT`.
 */
const LOADERS: Record<LocaleTag, () => Promise<LoadedPair>> = {
  'tr-TR': () => loadPair(import('antd/es/locale/tr_TR'), import('dayjs/locale/tr')),
  'ru-RU': () => loadPair(import('antd/es/locale/ru_RU'), import('dayjs/locale/ru')),
  'en-GB': () => loadPair(import('antd/es/locale/en_GB'), import('dayjs/locale/en-gb')),
  'en-US': () => loadPair(import('antd/es/locale/en_US')),
  'en-CA': () => loadPair(import('antd/es/locale/en_GB'), import('dayjs/locale/en-ca')),
  'fr-CA': () => loadPair(import('antd/es/locale/fr_CA'), import('dayjs/locale/fr-ca')),
  'de-CH': () => loadPair(import('antd/es/locale/de_DE'), import('dayjs/locale/de-ch')),
  'fr-CH': () => loadPair(import('antd/es/locale/fr_FR'), import('dayjs/locale/fr-ch')),
  'it-CH': () => loadPair(import('antd/es/locale/it_IT'), import('dayjs/locale/it-ch')),
  'sv-SE': () => loadPair(import('antd/es/locale/sv_SE'), import('dayjs/locale/sv')),
  'nb-NO': () => loadPair(import('antd/es/locale/nb_NO'), import('dayjs/locale/nb')),
  'fi-FI': () => loadPair(import('antd/es/locale/fi_FI'), import('dayjs/locale/fi')),
  'fr-FR': () => loadPair(import('antd/es/locale/fr_FR'), import('dayjs/locale/fr')),
  'de-DE': () => loadPair(import('antd/es/locale/de_DE'), import('dayjs/locale/de')),
  'es-ES': () => loadPair(import('antd/es/locale/es_ES'), import('dayjs/locale/es')),
  'en-AU': () => loadPair(import('antd/es/locale/en_GB'), import('dayjs/locale/en-au')),
};

const KNOWN_TAGS: ReadonlySet<string> = new Set(UI_LOCALES.map(({ tag }) => tag));
const loadedAntd = new Map<LocaleTag, AntdLocale>();
const loadedDayjs = new Map<string, ILocale>();
const inFlight = new Map<LocaleTag, Promise<LoadedPair>>();
const bundleCache = new Map<string, LocaleBundle>();
const extraLocaleFns = import.meta.env.MODE === 'test' ? new Set<typeof dayjs.locale>() : undefined;
let activeLocaleTag: LocaleTag = 'en-GB';
let activeWeekStartDay: WeekStartDay = 1;

function setDayjsLocale(preset: string | ILocale, object?: Partial<ILocale>, isLocal?: boolean) {
  dayjs.locale(preset as string, object, isLocal);
  if (extraLocaleFns) {
    for (const fn of extraLocaleFns) {
      fn(preset as string, object, isLocal);
    }
  }
}

/** Registers an additional Day.js `locale` function when a test runner pre-bundles `antd` separately. */
export function registerDayjsLocaleFn(fn: typeof dayjs.locale): void {
  if (!extraLocaleFns || fn === dayjs.locale || extraLocaleFns.has(fn)) return;
  extraLocaleFns.add(fn);
  for (const def of loadedDayjs.values()) {
    fn(def as unknown as string, undefined, true);
  }
  applyDayjsLocale(activeLocaleTag, activeWeekStartDay);
}

function resolveTag(locale: AppLanguage | LocaleTag): LocaleTag {
  return KNOWN_TAGS.has(locale) ? (locale as LocaleTag) : defaultLocaleOf(locale as AppLanguage);
}

/**
 * Applies the active Day.js locale and updates its `weekStart` to match the region/locale rule.
 * `rc-picker` reads `dayjs().locale(name).localeData().firstDayOfWeek()`, which reads `weekStart`.
 */
export function applyDayjsLocale(
  locale: AppLanguage | LocaleTag,
  weekStart?: WeekStartDay,
): string {
  const tag = resolveTag(locale);
  const dayjsName = dayjsNameOf(tag);
  const resolvedWeekStart = weekStart ?? firstDayOfWeek({ locale: tag });
  if (import.meta.env.MODE === 'test') {
    activeLocaleTag = tag;
    activeWeekStartDay = resolvedWeekStart;
  }
  const registry = (dayjs as unknown as { Ls: Record<string, Record<string, unknown> | undefined> })
    .Ls;
  const baseDef =
    loadedDayjs.get(dayjsName) ??
    (registry[dayjsName] as unknown as ILocale | undefined) ??
    (registry['en'] as unknown as ILocale | undefined);
  if (baseDef) {
    setDayjsLocale({ ...baseDef, name: dayjsName, weekStart: resolvedWeekStart }, undefined, true);
    setDayjsLocale(dayjsName);
  }
  return dayjsName;
}

function buildBundle(
  tag: LocaleTag,
  baseAntd: AntdLocale | undefined,
  weekStart: WeekStartDay,
): LocaleBundle {
  const dayjsName = dayjsNameOf(tag);
  const patchPicker = <T extends { lang: { locale: string } }>(picker: T | undefined) =>
    picker ? { ...picker, lang: { ...picker.lang, locale: dayjsName } } : undefined;
  const antd: AntdLocale = baseAntd
    ? {
        ...baseAntd,
        ...(baseAntd.DatePicker ? { DatePicker: patchPicker(baseAntd.DatePicker) } : {}),
        ...(baseAntd.Calendar ? { Calendar: patchPicker(baseAntd.Calendar) } : {}),
      }
    : ({ locale: dayjsName } as AntdLocale);
  return {
    antd,
    x: antd,
    dayjs: dayjsName,
    intl: tag,
    weekStart,
  };
}

/** True when the antd and Day.js locale chunk for `locale` has already resolved. */
export function isLocaleBundleLoaded(locale: AppLanguage | LocaleTag): boolean {
  return loadedAntd.has(resolveTag(locale));
}

/**
 * Loads the antd and Day.js locale chunk for `locale` lazily and caches the result.
 * Only the requested locale's chunk is fetched.
 */
export async function loadLocaleBundle(
  locale: AppLanguage | LocaleTag,
  options: LocaleBundleOptions = {},
): Promise<LocaleBundle> {
  const tag = resolveTag(locale);
  const dayjsName = dayjsNameOf(tag);
  if (!loadedAntd.has(tag)) {
    let pending = inFlight.get(tag);
    if (!pending) {
      pending = LOADERS[tag]().then((pair) => {
        loadedAntd.set(tag, pair.antd);
        loadedDayjs.set(dayjsName, pair.dayjsLocale);
        setDayjsLocale(pair.dayjsLocale, undefined, true);
        inFlight.delete(tag);
        for (const key of [...bundleCache.keys()]) {
          if (key.startsWith(`${tag}:`)) bundleCache.delete(key);
        }
        return pair;
      });
      inFlight.set(tag, pending);
    }
    await pending;
  }
  const weekStart = firstDayOfWeek({ region: options.region, locale: tag });
  applyDayjsLocale(tag, weekStart);
  return localeBundle(tag, options);
}

/** Preloads all 16 locale chunks. Used only by the unit test setup so synchronous tests work unchanged. */
export async function preloadAllLocaleBundles(): Promise<void> {
  if (import.meta.env.MODE === 'test') {
    await Promise.all(UI_LOCALES.map(({ tag }) => loadLocaleBundle(tag)));
  }
}

/**
 * Synchronous accessor for the antd, Ant Design X, Day.js and `Intl` objects of a locale tag.
 * Returns the loaded bundle once its chunk has resolved, or a minimal placeholder with accurate
 * `intl`, `dayjs` and `weekStart` values while the lazy chunk is in flight.
 */
export function localeBundle(
  locale: AppLanguage | LocaleTag,
  options: LocaleBundleOptions = {},
): LocaleBundle {
  const tag = resolveTag(locale);
  const weekStart = firstDayOfWeek({ region: options.region, locale: tag });
  const loaded = loadedAntd.get(tag);
  const cacheKey = `${tag}:${weekStart}:${loaded ? '1' : '0'}`;
  const cached = bundleCache.get(cacheKey);
  if (cached) return cached;
  const built = buildBundle(tag, loaded, weekStart);
  bundleCache.set(cacheKey, built);
  return built;
}
