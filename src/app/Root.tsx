import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { AuthGate, CheckingScreen, TextGate, type PlatformSession } from '@/auth';
import { productTag } from '@/auth/product/path';
import { useAuthState } from '@/auth/useAuthState';
import type { ModuleEnvironment } from '@/modules';

import { AppContent } from './App';
import { appPathname } from './base-path';
import { AppProviders } from './AppProviders';
import { useSetDensityHint } from './density';
import {
  useLanguage,
  useSetCatalogSource,
  useSetFormatting,
  useSetLanguage,
  useSetContentLanguage,
  useSetTenantTerms,
  type SaveLanguage,
} from './locale';
import { readTranslateChoice } from './locale/messages/translate-mode';
import { MISSING_KEYS_PATH, startMissingKeyReporter } from './locale/messages';
import { onCatalogRevalidate } from './locale/messages/remote-catalog';
import { usableModuleEnvironment, type ModuleEnvironmentKey } from './module-environment';
import { DEFAULT_TENANT_BRANDING, useSetTenantBranding } from './tenant-branding';
import type { ThemeModeChoice } from './theme-mode';
import {
  createShellViewData,
  loadShellAccount,
  loadUserLocale,
  saveUserLanguage,
  workspaceFromSite,
} from './view-data';

export interface RootProps {
  session: PlatformSession;
  initialThemeChoice?: ThemeModeChoice;
  /** For turning the engines off in tests. Enabled by default. */
  engines?: boolean;
  /** Content rendered while the session is open. Defaults to the shell. */
  children?: ReactNode;
  /**
   * Data mode of the module pages. When the mock server is on, `example` is passed; the page shows a sample-data label.
   * Sample data is not presented as live data. Defaults to `live`.
   */
  dataMode?: ModuleEnvironment['mode'];
  /**
   * Path of the opened URL. Defaults to `window.location.pathname`.
   * Pages that need no session (example: `/atonota-login`) do not go through AuthGate.
   */
  pathname?: string;
}

/**
 * The module environment builder is a separate chunk. The login screen does not download it (phone initial-load budget).
 * The chunk is requested as soon as the session opens. The shell and module page arrive later; the environment is ready by then.
 * If a module page opens before the environment arrives, the page shows a status and opens by itself once it arrives.
 */
const loadModuleEnvironment = () => import('@/shell/view-data/modules');

/** The landing page is a separate chunk. The chunk loads only at this URL. */
/** Longest wait for the user's language. After this the panel opens in the browser's language. */
const BOOT_LANGUAGE_WAIT_MS = 2000;

const ProductPage = lazy(() => import('@/auth/product/ProductPage'));

/** The translator in-context editing runtime loads only when `?translate=on` is requested (CW-P21). */
const TranslateModeRuntime = lazy(() => import('./locale/messages/TranslateModeRuntime'));

/**
 * Once the session opens, takes the language from the user language in the bootstrap data (IC-12).
 * Time zone and currency also come from the bootstrap data (IC-13).
 * Until the data arrives the screen is in the fallback language. If the request fails, language and formatting do not change.
 */
function UserLanguage({
  session,
  user,
  dataMode,
  onReady,
  children,
}: {
  session: PlatformSession;
  user: string;
  dataMode: ModuleEnvironment['mode'];
  onReady?: (settledUser: string) => void;
  children?: ReactNode;
}) {
  const setLanguage = useSetLanguage();
  const setContentLanguage = useSetContentLanguage();
  const setFormatting = useSetFormatting();
  const setBranding = useSetTenantBranding();
  const setTerms = useSetTenantTerms();
  const setCatalogSource = useSetCatalogSource();
  const setDensityHint = useSetDensityHint();
  const [siteLanguages, setSiteLanguages] = useState<{
    session: PlatformSession;
    user: string;
    codes: readonly string[];
    profileCode: string;
    logoUrl: string | null;
    testSite: boolean | undefined;
  }>();
  const activeLanguages =
    siteLanguages?.session === session && siteLanguages.user === user ? siteLanguages : undefined;
  const saveLanguage = useCallback<SaveLanguage>(
    async (code, signal) => {
      await saveUserLanguage(session.api, user, code, signal);
      if (signal.aborted) return;
      setSiteLanguages((current) =>
        current?.session === session && current.user === user
          ? { ...current, profileCode: code }
          : current,
      );
      // Tenant terms come in the profile language. The old ones no longer fit the screen.
      void loadUserLocale(session.api, user, signal).then((locale) => {
        if (!signal.aborted && locale !== undefined) setTerms(locale.terms ?? null);
      });
    },
    [session, setTerms, user],
  );
  useEffect(() => {
    const ctrl = new AbortController();
    let stopReporter: (() => void) | undefined;
    const refreshTerms = () => {
      if (ctrl.signal.aborted) return;
      void loadUserLocale(session.api, user, ctrl.signal).then((locale) => {
        if (ctrl.signal.aborted || locale === undefined) return;
        setTerms(locale.terms ?? null);
      });
    };
    void loadUserLocale(session.api, user, ctrl.signal)
      .then((locale) => {
        if (ctrl.signal.aborted) return;
        if (locale !== undefined) {
          // The boot language can be one the panel does not offer. Then the user's own profile is next.
          setLanguage(locale.language, locale.profileLanguageCode);
          setContentLanguage(locale.contentLanguage);
          setBranding(locale.branding);
          setTerms(locale.terms ?? null);
          setSiteLanguages({
            session,
            user,
            codes: locale.languageCodes,
            profileCode: locale.profileLanguageCode,
            logoUrl: locale.branding.logoUrl,
            testSite: locale.testSite,
          });
          setFormatting({
            time_zone: locale.time_zone,
            currency: locale.currency,
            region: locale.region,
            country_code: locale.country_code,
            measurement_system: locale.measurement_system,
            name_order: locale.name_order,
            phone_format: locale.phone_format,
            trend_colors: locale.trend_colors,
            country: locale.country,
            preferences: locale.preferences,
          });
          // The server's regional density suggestion (CC-P275). The user's own choice still wins.
          setDensityHint(locale.density_hint);
        }
        // CW-P20: keys that fell back to `en-GB` go to the server in one beacon when the page
        // closes. Only a server that reports the endpoint gets them. The CSRF token goes along.
        if (locale?.missingKeyReport)
          stopReporter = startMissingKeyReporter(`${session.config.siteUrl}${MISSING_KEYS_PATH}`, {
            csrf: () => session.csrf.get(),
          });
        // Frappe answers 417 for a missing method. So only a server that reports the endpoint is asked.
        if (locale?.messageCatalog)
          setCatalogSource({
            siteUrl: session.config.siteUrl,
            credentials: session.config.credentials,
          });
      })
      .finally(() => {
        if (!ctrl.signal.aborted) onReady?.(user);
      });

    const stopListening = onCatalogRevalidate(refreshTerms);
    return () => {
      ctrl.abort();
      stopListening();
      stopReporter?.();
      setCatalogSource(null);
      setTerms(null);
      setBranding(DEFAULT_TENANT_BRANDING);
      // The next user must not see this user's country format, time zone or currency.
      setContentLanguage(null);
      setFormatting({});
    };
  }, [
    session,
    user,
    setLanguage,
    setContentLanguage,
    setFormatting,
    setBranding,
    setTerms,
    setCatalogSource,
    setDensityHint,
    onReady,
  ]);
  const translateRequested =
    typeof window !== 'undefined' &&
    readTranslateChoice({ search: window.location.search, storage: window.sessionStorage });
  // The panel opens when the user's own language text is in memory.
  return (
    <TextGate waiting={<CheckingScreen />}>
      {translateRequested ? (
        <Suspense fallback={null}>
          <TranslateModeRuntime key={session.config.siteUrl} api={session.api} user={user} />
        </Suspense>
      ) : null}
      {children ?? (
        <SignedIn
          session={session}
          user={user}
          dataMode={dataMode}
          saveLanguage={saveLanguage}
          languageCodes={activeLanguages?.codes}
          profileLanguageCode={activeLanguages?.profileCode}
          logoUrl={activeLanguages?.logoUrl}
          testSite={activeLanguages?.testSite}
        />
      )}
    </TextGate>
  );
}

/** While the session is open, sets up the shell's data wiring: collection source and module environment. */
function SignedIn({
  session,
  user,
  dataMode,
  saveLanguage,
  languageCodes,
  profileLanguageCode,
  logoUrl,
  testSite,
}: {
  session: PlatformSession;
  user: string;
  dataMode: ModuleEnvironment['mode'];
  saveLanguage: SaveLanguage;
  languageCodes: readonly string[] | undefined;
  profileLanguageCode: string | undefined;
  logoUrl: string | null | undefined;
  testSite: boolean | undefined;
}) {
  const locale = useLanguage();
  // The menu's reply is newer than the boot reply. It also arrives when the boot request failed.
  const [menuTestSite, setMenuTestSite] = useState<boolean>();
  const [fullName, setFullName] = useState<string | undefined>(undefined);
  useEffect(() => {
    const ctrl = new AbortController();
    void loadShellAccount(session.api, user, ctrl.signal).then((account) => {
      if (!ctrl.signal.aborted) setFullName(account.fullName);
    });
    return () => ctrl.abort();
  }, [session, user]);
  // The environment is stored with the session, user, mode and language it was built for.
  // When the session, user or mode changes, the old environment is not used.
  // If only the language changes, the client is kept, so an open form stays open (AJA-5773).
  const [loaded, setLoaded] = useState<
    (ModuleEnvironmentKey & { session: PlatformSession; env: ModuleEnvironment }) | undefined
  >(undefined);
  const modules = usableModuleEnvironment(loaded, { session, user, dataMode, locale });
  useEffect(() => {
    let active = true;
    void loadModuleEnvironment().then(({ createShellModuleEnvironment, withModuleLocale }) => {
      if (!active) return;
      const key = { session, user, dataMode, locale };
      setLoaded((previous) => {
        const current = usableModuleEnvironment(previous, key);
        const env = current
          ? withModuleLocale(current, locale)
          : createShellModuleEnvironment({
              api: session.api,
              tenant: session.config.siteUrl,
              user,
              locale,
              mode: dataMode,
            });
        return { ...key, env };
      });
    });
    return () => {
      active = false;
    };
  }, [session, user, dataMode, locale]);
  // Data wiring is rebuilt only when the session or user changes. The name arrives later.
  // The workspace is the session's site. If the URL cannot be parsed, no workspace is added; the switcher shows only the logo.
  const base = useMemo(() => {
    const workspaces = workspaceFromSite(session.config.siteUrl);
    return {
      ...createShellViewData(session.api, session.config.siteUrl, undefined, setMenuTestSite),
      ...(workspaces ? { workspaces } : {}),
    };
  }, [session]);
  const viewData = useMemo(
    () => ({
      ...base,
      ...(modules ? { modules } : {}),
      account: { user, ...(fullName ? { fullName } : {}) },
      signOut: () => session.auth.signOut(),
      saveLanguage,
      ...(languageCodes ? { languageCodes } : {}),
      ...(profileLanguageCode !== undefined ? { profileLanguageCode } : {}),
      ...(logoUrl ? { logoUrl } : {}),
      testSite: menuTestSite ?? testSite,
    }),
    [
      base,
      modules,
      user,
      fullName,
      session,
      saveLanguage,
      languageCodes,
      profileLanguageCode,
      logoUrl,
      menuTestSite,
      testSite,
    ],
  );
  return <AppContent viewData={viewData} />;
}

/**
 * Outermost root of the application.
 * Theme and design providers sit outside AuthGate. So the login, waiting and error
 * screens also use the light and dark theme tokens.
 * Once the session opens, the shell is wired to the session user and the shared API client.
 */
export function Root({
  session,
  initialThemeChoice,
  engines = true,
  children,
  dataMode = 'live',
  pathname = typeof window === 'undefined' ? '/' : window.location.pathname,
}: RootProps) {
  const authState = useAuthState(session.auth);
  const [bootSettledFor, setBootSettledFor] = useState<string | null>(null);
  const signedInUser = authState.status === 'signed_in' ? authState.user : null;
  // The user's language comes with the boot data. Late boot data must not keep the panel closed.
  useEffect(() => {
    if (signedInUser === null || bootSettledFor === signedInUser) return undefined;
    const timer = setTimeout(() => setBootSettledFor(signedInUser), BOOT_LANGUAGE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [signedInUser, bootSettledFor]);
  // In production the URL starts with `/panel/`. The comparison uses the in-app path.
  const tag = productTag(appPathname(pathname));
  if (tag) {
    // The landing page does not require a session (G-165). Theme and design providers are still set up.
    return (
      <AppProviders
        initialLanguage={tag}
        {...(initialThemeChoice ? { initialThemeChoice } : {})}
        engines={engines}
      >
        <Suspense fallback={null}>
          <ProductPage tag={tag} consent={session.api.consent} />
        </Suspense>
      </AppProviders>
    );
  }
  const deferCatalogLoad =
    authState.status === 'checking' || (signedInUser !== null && bootSettledFor !== signedInUser);
  return (
    <AppProviders
      {...(initialThemeChoice ? { initialThemeChoice } : {})}
      includeModules={signedInUser !== null}
      deferCatalogLoad={deferCatalogLoad}
      engines={engines}
    >
      <AuthGate session={session}>
        {(user) => (
          <UserLanguage
            key={user}
            session={session}
            user={user}
            dataMode={dataMode}
            onReady={setBootSettledFor}
          >
            {children}
          </UserLanguage>
        )}
      </AuthGate>
    </AppProviders>
  );
}
