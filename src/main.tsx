import '@fontsource-variable/outfit';
import '@/design/east-asian.css';
import '@/design/script-typography.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { applyFontPolicy } from '@/adaptive/reduced-data';
import { Root } from '@/app/Root';
import { createPlatformSession } from '@/auth';
import { retiredProductRedirect } from '@/auth/product/path';
import {
  installDefaultTrustedTypesPolicy,
  type TrustedTypesTarget,
} from '@/components/safe-html/default-policy';
import { installCspNonce } from '@/design/csp-nonce';
import { installTextareaMeasureStyle } from '@/design/textarea-measure';
import { SampleDataNotice } from '@/mocks/SampleDataNotice';
import { startApiMocks } from '@/mocks/start';
import { mockWorkerOptions } from '@/mocks/worker-url';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Kök öğe bulunamadı: #root');
}
const root = container;

// An old product language address becomes the English one before the first render.
// The history entry is replaced, so the back button does not return to the old address.
const movedTo = retiredProductRedirect(window.location);
if (movedTo) window.history.replaceState(null, '', movedTo);

// The Trusted Types default policy is installed before the first render (GV-2, AJA-2283).
// If the mock server is enabled, only its worker URL is allowed. The condition matches `startApiMocks`.
const mocksOn =
  import.meta.env.VITE_API_MOCKS !== 'off' &&
  (import.meta.env.DEV || import.meta.env.VITE_API_MOCKS === 'on');
installDefaultTrustedTypesPolicy(globalThis as TrustedTypesTarget, {
  scriptUrls: mocksOn ? [mockWorkerOptions(import.meta.env.BASE_URL).url] : [],
});

// If the server supplied a CSP nonce, style and script elements added at runtime carry it.
installCspNonce();

// The text fields' hidden measurement box gets its style in a way the CSP allows.
installTextareaMeasureStyle();

// Only Outfit loads in reduced-data mode. Otherwise each face loads on glyph demand.
const { reducedData } = applyFontPolicy({
  loadCodeFont: () => import('@fontsource/jetbrains-mono/400.css'),
});
if (!reducedData) {
  // The system stack remains available if the optional stylesheet fails to load.
  void import('@/design/cyrillic-font.css').catch(() => undefined);
}

// If the mock server is enabled, it starts before any API requests.
const mocks = await startApiMocks();

// The session is created once. The browser holds no access token (see src/auth/README.md).
const session = createPlatformSession({
  env: {
    VITE_SITE_URL: import.meta.env.VITE_SITE_URL ?? '',
    VITE_IDP_URL: import.meta.env.VITE_IDP_URL ?? '',
    VITE_IDP_REALM: import.meta.env.VITE_IDP_REALM ?? '',
    VITE_AI_ROUTE: import.meta.env.VITE_AI_ROUTE ?? '',
    VITE_CSRF_META_NAME: import.meta.env.VITE_CSRF_META_NAME ?? '',
  },
  origin: window.location.origin,
  document,
  navigate: (url) => window.location.assign(url),
  currentPath: () => window.location.pathname + window.location.search,
  // When the mock server is enabled, the sample CSRF value comes from here.
  ...(mocks.active ? { csrfToken: mocks.csrfToken } : {}),
});

createRoot(root).render(
  <StrictMode>
    {mocksOn && mocks.active ? <SampleDataNotice /> : null}
    {/* When the mock server is enabled, modules run in sample-data mode. Sample data is never shown as live. */}
    <Root session={session} dataMode={mocks.active ? 'example' : 'live'} />
  </StrictMode>,
);
