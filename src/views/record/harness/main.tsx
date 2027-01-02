/**
 * Record screen harness page. Only for development and browser tests.
 *
 * TEMPORARY: once the `src/design` and `src/app` provider of the `foundation` work merge into
 * `main`, this page will use the shared theme provider.
 */
import { preloadBundledCatalogs } from '@/app/locale/messages';
import '@fontsource-variable/outfit';
import '@fontsource/jetbrains-mono/400.css';

import { StrictMode, useRef, useEffect, useState } from 'react';

import { AppProviders } from '@/app/AppProviders';
import { ThemeModeProvider } from '@/app/ThemeModeProvider';
import { LanguageProvider, resolveLanguage, textMatches } from '@/app/locale';
import { readCountry } from '@/app/locale/country-formats';
import { useSetLanguage } from '@/app/locale/language-context';
import { sampleBootstrap } from '@/mocks/fixtures';

import { createRoot } from 'react-dom/client';
import { EMPTY_LEAVE_CONTEXT, LEAVE_CONTEXT, LEAVE_META } from './leaveFixture';
import { COUNTRY_RECORD, countryMeta } from './countryFixture';
import { CHECKBOX_META, orderedCheckboxMeta } from './checkboxFixture';
import { HARNESS_META, HARNESS_RECORD } from './expenseFixture';
import { LifecycleHarness } from './LifecycleHarness';

import {
  type DocTypeMeta,
  type NewRecordContext,
  RecordApiError,
  type RecordDataAdapter,
  type RecordDocument,
  RecordView,
  type SiteFormatting,
} from '../index';

/**
 * The test page shows the sample session. Its texts and labels are Turkish, so the page uses the
 * sample user's language, not the fallback language. The fallback language became English (AJA-1413).
 * `?lang=en` opens the English text (CW-P5).
 */
const SEARCH = new URLSearchParams(window.location.search);

/**
 * `?locale=<tag>` opens the page in a profile language (CW-P22). Example: `?locale=en-GB`.
 * The page then runs inside the app providers: language, Ant Design locale, design CSS and the
 * touch target engine. Without the parameter the page stays as it was, in the sample user's language.
 */
const LOCALE_PARAM = SEARCH.get('locale');

const HARNESS_LANGUAGE = resolveLanguage(
  SEARCH.get('lang') ?? LOCALE_PARAM ?? sampleBootstrap.user.language,
);

const CW_P18_META: DocTypeMeta = {
  schema: {
    name: 'Contact',
    module: 'Contacts',
    sensitivity: 'standard',
    title_field: 'first_name',
    search_fields: 'first_name,email_id',
    sort_field: 'modified',
    fields: [
      {
        fieldname: 'person_section',
        fieldtype: 'Section Break',
        label: 'Kişi ve iletişim',
        read_only: false,
        component: 'section',
        sensitivity: 'standard',
      },
      {
        fieldname: 'first_name',
        fieldtype: 'Data',
        label: 'Ad',
        reqd: true,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'last_name',
        fieldtype: 'Data',
        label: 'Soyad',
        reqd: true,
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'pronunciation',
        fieldtype: 'Data',
        label: 'Okunuş',
        read_only: false,
        component: 'input',
        sensitivity: 'standard',
      },
      {
        fieldname: 'phone',
        fieldtype: 'Phone',
        label: 'Telefon',
        read_only: false,
        component: 'phone',
        sensitivity: 'standard',
      },
      {
        fieldname: 'email_id',
        fieldtype: 'Data',
        options: 'Email',
        label: 'E-posta',
        read_only: false,
        component: 'email',
        sensitivity: 'standard',
      },
    ],
  },
  child_tables: {},
  catalog_version: 2,
  meta_hash: 'cccc',
  perm_version: 'dddd',
  mobile_cache_allowed: false,
};

const CW_P18_RECORD: RecordDocument = {
  name: 'CNT-0001',
  modified: '2026-12-26 09:00:00.000001',
  docstatus: 0,
  first_name: 'Örnek',
  last_name: '',
  pronunciation: '',
  phone: '+41446681800',
  email_id: 'kullanıcı@örnek.com.tr',
};

const CW_P18_LEGACY_PHONE_RECORD: RecordDocument = {
  ...CW_P18_RECORD,
  name: 'CNT-0099',
  first_name: 'Örnek',
  phone: '212-555',
};

/** Gives the language of the page to the provider, as the app does after the user's choice. */
function ProviderLanguage({ language }: { language: string }) {
  const setLanguage = useSetLanguage();
  useEffect(() => setLanguage(language), [language, setLanguage]);
  return null;
}

export function HarnessApp() {
  // A test changes the language of the open form with the event `harness:language`. There is no
  // button for it, because a click would move the focus out of the field.
  const [language, setLanguage] = useState(HARNESS_LANGUAGE);
  useEffect(() => {
    const change = (event: Event) =>
      setLanguage(resolveLanguage((event as CustomEvent<string>).detail));
    window.addEventListener('harness:language', change);
    return () => window.removeEventListener('harness:language', change);
  }, []);
  const [params] = useState(() => new URLSearchParams(window.location.search));
  // `?theme=system` has no fixed theme: the form follows the provider, as in the app.
  const followsApp = params.get('theme') === 'system';
  const themeMode = followsApp ? undefined : params.get('theme') === 'dark' ? 'dark' : 'light';
  const scenario = params.get('scenario') ?? 'ready';
  const isCountry = scenario === 'country';
  const [saved, setSaved] = useState('');
  const isLeave = scenario === 'leave' || scenario === 'leave-prefill';
  const isCwP18 = scenario === 'cw-p18';
  const cwP18CountryParam = params.get('country') ?? params.get('region');
  const cwP18CountryCode = cwP18CountryParam === 'none' ? null : (cwP18CountryParam ?? 'CH');
  const cwP18Formatting: SiteFormatting | undefined = isCwP18
    ? {
        region: params.get('uiRegion') ?? 'GB',
        country_code: cwP18CountryCode,
        phone_format: params.get('phoneFormat') === 'national' ? 'national' : 'international',
        ...(params.get('nameOrder') === 'family_first' || params.get('nameOrder') === 'given_first'
          ? { name_order: params.get('nameOrder') as 'family_first' | 'given_first' }
          : {}),
      }
    : undefined;
  // Host-supplied defaults for a new record. No network request is made.
  const getLeaveContext = async (): Promise<NewRecordContext> => {
    const context = params.get('context');
    if (context === 'network') {
      throw new RecordApiError({ code: 'network', message: 'Context request failed' });
    }
    if (context === 'forbidden' || context === 'unauthenticated') {
      throw new RecordApiError({
        code: 'unauthorized',
        status: context === 'forbidden' ? 403 : 401,
        message: 'Context request failed',
      });
    }
    if (context === 'validation') {
      throw new RecordApiError({ code: 'validation', status: 417, message: 'Invalid request' });
    }
    if (context === 'empty') return EMPTY_LEAVE_CONTEXT;
    if (context === 'zero') {
      return { ...LEAVE_CONTEXT, values: { ...LEAVE_CONTEXT.values, leave_balance: 0 } };
    }
    if (context === 'no-allocation') {
      return {
        ...LEAVE_CONTEXT,
        values: { ...LEAVE_CONTEXT.values, leave_type: null, leave_balance: null },
        sources: { ...LEAVE_CONTEXT.sources, leave_type: null, leave_balance: null },
      };
    }
    return LEAVE_CONTEXT;
  };
  const [linkFailOnce, setLinkFailOnce] = useState(params.get('linkError') === '1');
  const [currentIndex, setCurrentIndex] = useState(3);
  const [assistCalls, setAssistCalls] = useState(0);
  const mainRef = useRef<HTMLElement | null>(null);

  const adapter: RecordDataAdapter = {
    getDocTypeMeta: async () =>
      isCountry
        ? countryMeta(language === 'tr' ? 'tr' : 'en')
        : scenario === 'checkbox'
          ? params.has('builder')
            ? orderedCheckboxMeta()
            : CHECKBOX_META
          : isLeave
            ? LEAVE_META
            : isCwP18
              ? CW_P18_META
              : HARNESS_META,
    getNewRecordContext: scenario === 'leave-prefill' ? getLeaveContext : undefined,
    getRecord: async () => {
      if (scenario === 'error') {
        throw new RecordApiError({
          code: 'network',
          message: 'Sunucuya ulaşılamadı.',
        });
      }
      if (scenario === 'unauthorized') {
        throw new RecordApiError({
          code: 'unauthorized',
          status: 403,
          message: 'Bu kaydı görüntüleme yetkiniz bulunmuyor.',
        });
      }
      if (isCwP18) {
        return params.get('legacyPhone') === '1' ? CW_P18_LEGACY_PHONE_RECORD : CW_P18_RECORD;
      }
      return isCountry ? COUNTRY_RECORD : HARNESS_RECORD;
    },
    saveRecord: async (saveParams) => {
      const payload = JSON.stringify(saveParams.data);
      mainRef.current?.setAttribute('data-last-saved', payload);
      if (!isCwP18) {
        setSaved(payload);
      }
      return {
        ...(isCountry
          ? COUNTRY_RECORD
          : isCwP18
            ? params.get('legacyPhone') === '1'
              ? CW_P18_LEGACY_PHONE_RECORD
              : CW_P18_RECORD
            : HARNESS_RECORD),
        ...saveParams.data,
        modified: '2026-11-22 10:15:00.000001',
      };
    },
    searchLink: async ({ txt }) => {
      if (linkFailOnce) {
        setLinkFailOnce(false);
        throw new RecordApiError({
          code: 'network',
          message: 'Arama sunucusuna ulaşılamadı.',
        });
      }
      const all = [
        { value: 'DEP-ENG', label: 'Mühendislik', description: 'Yazılım geliştirme' },
        { value: 'DEP-OPS', label: 'Operasyon', description: 'Saha operasyonları' },
      ];
      return all.filter((item) => textMatches(item.label, txt ?? ''));
    },
  };

  const page = (
    <main ref={mainRef} data-assist-calls={assistCalls} data-saved={saved}>
      {isCountry ? (
        <LanguageProvider
          initialLanguage={HARNESS_LANGUAGE}
          initialFormatting={{ country: readCountry(JSON.parse(params.get('formats') ?? 'null')) }}
        >
          <ProviderLanguage language={language} />
          <RecordView
            doctype="Demo Invoice"
            name="DEMO-0001"
            adapter={adapter}
            themeMode={themeMode}
            locale={language}
          />
        </LanguageProvider>
      ) : isCwP18 ? (
        <RecordView
          doctype="Contact"
          {...(params.get('mode') === 'edit'
            ? {
                name:
                  params.get('legacyPhone') === '1'
                    ? CW_P18_LEGACY_PHONE_RECORD.name
                    : CW_P18_RECORD.name,
              }
            : { createMode: true })}
          adapter={adapter}
          themeMode={themeMode}
          locale={language}
          formatting={cwP18Formatting}
          breadcrumbs={[]}
        />
      ) : scenario === 'lifecycle' ? (
        <LifecycleHarness params={params} locale={language} themeMode={themeMode} />
      ) : scenario === 'checkbox' ? (
        <RecordView
          doctype={CHECKBOX_META.schema.name}
          createMode
          adapter={adapter}
          themeMode={themeMode}
          locale={language}
          breadcrumbs={[]}
        />
      ) : isLeave ? (
        <RecordView
          doctype="Leave Application"
          title="Yeni izin talebi"
          saveActionLabel="Talebi gönder"
          createMode
          adapter={adapter}
          themeMode={themeMode}
          locale={language}
          breadcrumbs={[]}
          {...(params.get('assist') === '1'
            ? { onAssistField: () => setAssistCalls((count) => count + 1) }
            : {})}
        />
      ) : (
        <RecordView
          doctype="Expense Claim"
          {...(scenario === 'empty' || scenario === 'new'
            ? {}
            : { name: `HR-EXP-000${currentIndex}` })}
          // `?scenario=new` opens an empty form for adding a record (CW-P22).
          {...(scenario === 'new' ? { createMode: true } : {})}
          adapter={adapter}
          themeMode={themeMode}
          locale={language}
          navigator={{
            currentIndex,
            totalCount: 1284,
            onNavigate: (next) => setCurrentIndex(next),
          }}
        />
      )}
    </main>
  );
  return followsApp ? <ThemeModeProvider>{page}</ThemeModeProvider> : page;
}

function HarnessRoot() {
  if (!LOCALE_PARAM) return <HarnessApp />;
  return (
    <AppProviders initialLanguage={LOCALE_PARAM} initialThemeChoice="light">
      <HarnessApp />
    </AppProviders>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('Kök öğe bulunamadı: #root');
}

// This page has no language provider. Its text is loaded before the first render.
await preloadBundledCatalogs();
createRoot(root).render(
  <StrictMode>
    <HarnessRoot />
  </StrictMode>,
);
