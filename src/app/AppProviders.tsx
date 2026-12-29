import { App as AntdApp, ConfigProvider, theme as antdThemeApi } from 'antd';
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

import { TextGate } from '@/auth/TextGate';
import { buildAntdTheme } from '@/design/antd-theme';
import { installCspNonce } from '@/design/csp-nonce';
import { ensureDesignStyles } from '@/design/css-variables';
import { densityComponentSize } from '@/design/density';
import { FocusDimOverlay } from '@/engines/focus-dim';
import { startFocusMode } from '@/engines/focus-mode';
import { startHitAreaEngine } from '@/engines/hit-area';

import { useDensity } from './density';
import { DensityProvider } from './DensityProvider';
import {
  LanguageProvider,
  useLocaleBundle,
  useTextDirection,
  type CatalogRemoteSource,
  type SiteFormatting,
  type TenantTerms,
} from './locale';
import {
  DEFAULT_TENANT_BRANDING,
  TenantBrandingContext,
  useTenantBranding,
  type TenantBranding,
} from './tenant-branding';
import { ThemeModeProvider } from './ThemeModeProvider';
import { useThemeMode, type ThemeModeChoice } from './theme-mode';
import { usePrefersReducedMotion } from './use-reduced-motion';

/** Body background and text colour come from antd tokens; the page root follows the theme too. */
function BodyTheme() {
  const { token } = antdThemeApi.useToken();
  useEffect(() => {
    document.body.style.backgroundColor = token.colorBgLayout;
    document.body.style.color = token.colorText;
  }, [token.colorBgLayout, token.colorText]);
  return null;
}

/**
 * The server's CSP nonce value. It is read once when the page opens; the value stays the same for the page's lifetime.
 * antd and other libraries give this value to the style elements they add at runtime.
 * Setup happens before the children render. If there is no value, no element gets a nonce.
 */
function useCspConfig(): { nonce: string } | undefined {
  return useMemo(() => {
    const nonce = installCspNonce();
    return nonce ? { nonce } : undefined;
  }, []);
}

function ThemedProviders({ children }: { children: ReactNode }) {
  const { resolved } = useThemeMode();
  const csp = useCspConfig();
  const reducedMotion = usePrefersReducedMotion();
  const { antd: locale } = useLocaleBundle();
  const branding = useTenantBranding();
  const direction = useTextDirection();
  // The component size comes from the density profile (CW-P26). Components do not pick it themselves.
  const componentSize = densityComponentSize[useDensity().profile];

  useLayoutEffect(() => {
    ensureDesignStyles(document, { primaryColor: branding.primaryColor });
  }, [branding.primaryColor]);

  const theme = useMemo(
    () => buildAntdTheme(resolved, { reducedMotion, primaryColor: branding.primaryColor }),
    [resolved, reducedMotion, branding.primaryColor],
  );

  return (
    <ConfigProvider
      theme={theme}
      locale={locale}
      direction={direction}
      {...(componentSize ? { componentSize } : {})}
      {...(csp ? { csp } : {})}
    >
      <AntdApp>
        <BodyTheme />
        {children}
        <FocusDimOverlay />
      </AntdApp>
    </ConfigProvider>
  );
}

export interface AppProvidersProps {
  children: ReactNode;
  initialThemeChoice?: ThemeModeChoice;
  /**
   * Initial language. Defaults to the fallback language. Once the session opens, the language comes from the bootstrap data.
   * Tests supply the language here.
   */
  initialLanguage?: string;
  /** Initial time zone and currency. Once the session opens, they come from the bootstrap data. Tests supply them here. */
  initialFormatting?: SiteFormatting;
  /** Initial tenant branding. Once the session opens, branding comes from the bootstrap data (G-67). */
  initialBranding?: TenantBranding | undefined;
  /** Initial tenant terminology overrides (CC-P304). */
  initialTerms?: TenantTerms | null;
  /** Remote source for versioned message catalogues (CC-P286). */
  catalogSource?: CatalogRemoteSource | null;
  /** Signed-out screens only need shared control and language labels. */
  includeModules?: boolean;
  /**
   * Defers loading the bundled language chunk until session language discovery settles.
   * If given, the children render before the text arrives and use `TextGate` themselves.
   */
  deferCatalogLoad?: boolean;
  /** For turning the engines off in tests. Enabled by default. */
  engines?: boolean;
}

/**
 * Application root: language context, design CSS, theme mode, antd ConfigProvider,
 * focus mode engine, touch target engine and focus scrim.
 */
export function AppProviders({
  children,
  initialThemeChoice,
  initialLanguage,
  initialFormatting,
  initialBranding,
  initialTerms,
  catalogSource,
  includeModules = true,
  deferCatalogLoad,
  engines = true,
}: AppProvidersProps) {
  const [branding, setBranding] = useState<TenantBranding>(
    () => initialBranding ?? DEFAULT_TENANT_BRANDING,
  );
  const brandingContext = useMemo(() => ({ branding, setBranding }), [branding]);

  useEffect(() => {
    return () => {
      ensureDesignStyles(document);
    };
  }, []);

  useEffect(() => {
    if (!engines) return;
    const stopFocus = startFocusMode();
    const hit = startHitAreaEngine();
    return () => {
      stopFocus();
      hit.stop();
    };
  }, [engines]);

  return (
    <TenantBrandingContext.Provider value={brandingContext}>
      <LanguageProvider
        initialLanguage={initialLanguage}
        initialFormatting={initialFormatting}
        {...(initialTerms !== undefined ? { initialTerms } : {})}
        {...(catalogSource !== undefined ? { catalogSource } : {})}
        includeModules={includeModules}
        deferCatalogLoad={deferCatalogLoad}
        renderBeforeText
      >
        <ThemeModeProvider {...(initialThemeChoice ? { initialChoice: initialThemeChoice } : {})}>
          <DensityProvider>
            <ThemedProviders>
              {deferCatalogLoad === undefined ? <TextGate>{children}</TextGate> : children}
            </ThemedProviders>
          </DensityProvider>
        </ThemeModeProvider>
      </LanguageProvider>
    </TenantBrandingContext.Provider>
  );
}
