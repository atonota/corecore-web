// Mock server scenarios chosen by browser tests.
// The mock server runs in the browser. Playwright's `page.route` does not see these requests.
// So the test writes a scenario name to `sessionStorage` before the page opens. Example:
//   await page.addInitScript(() => sessionStorage.setItem('atonota.mock-senaryo', 'cikis-hatasi'));
// The mock server reads this name on start. This file is bundled only with the mock server.
import { adminMockState, sampleReportApproval } from './admin';
import { setAiSaveHold } from './ai-save-hold';
import { crmMockState } from './crm';
import { customizationMockState } from './customization';
import { appModulesMockState } from './app-modules';
import { resetApprovalsState } from './approvals';
import { PANEL_ROLE_PROFILES, SAMPLE_PRODUCTS } from './fixtures';
import { type LogoutOutcome, mockState } from './handlers';
import { resetIdentityState } from './identity';
import { PURCHASING_DOCTYPES } from '@/modules/purchasing';

import { pressBillingState } from './press-billing';
import { SESSION_OPERATOR_ROLE } from './press-ops';
import { pressPlansState } from './press-plans';
import { type AssignFault, userAdminState } from './user-admin';

export const MOCK_SCENARIO_KEY = 'atonota.mock-senaryo';

const SCENARIOS: Record<string, () => void> = {
  'guardian-de': () => {
    mockState.guardian = {
      country: 'DE',
      age: 14,
      guardian_consent_required: true,
      status: 'required',
    };
  },
  'guardian-se': () => {
    mockState.guardian = {
      country: 'SE',
      age: 14,
      guardian_consent_required: false,
      status: 'not_required',
    };
  },
  'guardian-pending': () => {
    mockState.guardian = {
      country: 'DE',
      age: 14,
      guardian_consent_required: true,
      status: 'pending',
    };
  },
  'cikis-hatasi': () => setLogout('failure'),
  'cikis-yabanci-adres': () => setLogout('foreign_url'),
  // Starts signed out. The sign-in screen, the "AtonotA Login" button and enabled platforms show.
  'oturum-kapali': () => {
    mockState.signedIn = false;
  },
  /** The profile language save is refused (403 `PermissionError`, AJA-1772). */
  'dil-kaydi-red': () => {
    mockState.languageSaveRejected = true;
  },
  /** CW-P75: the provider save waits for `/__mock/saglayici/birak`, then succeeds. */
  'saglayici-kayit-bekler': () => setAiSaveHold('hold'),
  /** CW-P75: the provider save waits, writes the record, then answers 503 (outcome unknown). */
  'saglayici-kayit-belirsiz': () => setAiSaveHold('unknown'),
  /** The provider save and test endpoints return a rate limit (429 `gateway_busy`). */
  'saglayici-mesgul': () => {
    mockState.providerBusy = true;
  },
  // Signed out with no enabled platform. Only the AtonotA Login button shows.
  'platform-yok': () => {
    mockState.signedIn = false;
    mockState.loginProviders = [];
  },
  /** The person's Press role does not allow billing (CW-P34). The menu has no invoices link. */
  'fatura-yetkisi-yok': () => {
    pressBillingState.allowBilling = false;
  },
  /** The plan payment fails (CW-P35). The plan stays the same. */
  'odeme-basarisiz': () => {
    pressPlansState.checkout = 'Failed';
  },
  // Four panel roles (AJA-831). The scenario changes the boot data roles and the readable types.
  'rol-tenant-admin': () => setRole('Tenant Admin'),
  'rol-tenant-admin-assistant': () => setRole('Tenant Admin Assistant'),
  'rol-reseller-admin': () => setRole('Reseller Admin'),
  'rol-reseller-assistant': () => setRole('Reseller Assistant'),
  /** A platform operator with the Press operator role (CW-P37). No tenant type is readable. */
  'rol-operator': () => {
    mockState.roles = ['Website User', SESSION_OPERATOR_ROLE];
    mockState.readableDocTypes = new Set();
  },
  /** Purchasing types are readable and hold sample rows (CW-P58, `./purchasing.ts`). */
  'satin-alma': () => {
    mockState.readableDocTypes = new Set([...mockState.readableDocTypes, ...PURCHASING_DOCTYPES]);
  },
  /** The first help request gets a server error (500). Later requests get a response. */
  'yardim-ilk-istek-hatasi': () => {
    mockState.helpFailures = 1;
  },
  /** The help of the `title` field carries long text and one long word (AJA-6426). */
  'yardim-uzun-metin': () => {
    mockState.longFieldHelp = true;
  },
  /**
   * The role matrix asks for "Reseller Customer Link" at the start. In this scenario the type is
   * not on the server and the role permission endpoint answers with 404 (AJA-3947).
   */
  'rol-matrisi-eksik-tur': () => {
    adminMockState.missingDoctypes.add('Reseller Customer Link');
  },
  /** Role permission writes wait 3 seconds, so the test can try to leave a pending save (CW-P70). */
  'rol-kaydi-yavas': () => {
    adminMockState.roleWriteDelayMs = 3000;
  },
  /** The first role permission write of "Custom Field" fails with 503 (CW-P70). */
  'rol-satiri-hata': () => {
    adminMockState.failFirstWrite.add('Custom Field');
  },
  // Support report permission (CC-P361). The person is the company administrator.
  /** Each write waits, so a test can press the button twice. */
  'rapor-izni-yavas': () => setSupportReport({ delayMs: 800 }),
  /** One permission is open for two hours. */
  'rapor-izni-acik': () =>
    setSupportReport({ approvals: [sampleReportApproval('Örnek giriş sorununu incele.', 7200)] }),
  /** The open permission ends after a few seconds. */
  'rapor-izni-bitiyor': () =>
    setSupportReport({ approvals: [sampleReportApproval('Örnek giriş sorununu incele.', 6)] }),
  /** The first write answers 503. Later writes work. */
  'rapor-izni-belirsiz': () => setSupportReport({ status: 503 }),
  /** Two permissions are open. The server normally keeps one, but the list can carry more. */
  'rapor-izni-iki': () =>
    setSupportReport({
      approvals: [
        sampleReportApproval('Örnek giriş sorununu incele.', 7200),
        {
          ...sampleReportApproval('Örnek dışa aktarma sorununu incele.', 3600),
          approval_id: 'SUP-2',
        },
      ],
    }),
  /** The write gets no answer before the time limit of the panel. */
  'rapor-izni-yanitsiz': () => setSupportReport({ delayMs: 120_000 }),
  /** The list answers 503 every time. */
  'rapor-izni-liste-503': () => setSupportReport({ listStatus: 503 }),
  /** The profile has the role, but the server refuses the list. */
  'rapor-izni-liste-403': () => setSupportReport({ listStatus: 403 }),
  /**
   * In developer mode, the server rejects sidebar writes with HTTP 403 (AJA-2534).
   */
  'ozellestirme-gelistirici-kipi': () => {
    customizationMockState.setDeveloperMode(true);
  },
  /** Delay name and menu saves so the user can open another form while a save is pending. */
  'ozellestirme-yavas-kayit': () => {
    customizationMockState.setSlowWrites(true);
  },
  /** Delay saves and hold field writes until the test releases them. */
  'ozellestirme-bekleyen-alan-kaydi': () => {
    customizationMockState.setSlowWrites(true);
    customizationMockState.setHoldFieldWrites(true);
  },
  /**
   * The site enables Finnish and the sample user's profile language is Finnish (CW-P20).
   * The e2e build has a `fi-FI` test catalogue that misses three keys.
   */
  'fince-dil': () => {
    mockState.languages.push({ code: 'fi', name: 'Suomi' });
    mockState.userLanguage = 'fi';
  },
  /** The site enables Finnish. The profile language stays as it is (CW-P20). */
  'fince-acik': () => {
    mockState.languages.push({ code: 'fi', name: 'Suomi' });
  },
  /** The sample user has three unread notifications (G-93). */
  'uc-okunmamis-bildirim': () => {
    mockState.unreadNotifications = 3;
  },
  // User language in the boot data (IC-14, AJA-1364).
  'dil-en': () => {
    mockState.userLanguage = 'en';
  },
  /** The boot data has no language. The screen stays in the fallback language. */
  'dil-yok': () => {
    mockState.userLanguage = '';
  },
  /** The server suggests the compact density for the region (CC-P275, CW-P26). */
  'yogunluk-oneri-siki': () => {
    mockState.densityHint = 'compact';
  },
  /** The boot data asks for a red rise and a green fall, as in `JP` (CC-P275, CW-P11). */
  'artis-kirmizi': () => {
    mockState.trendColors = { increase: 'red', decrease: 'green' };
  },
  // States of the "Identity" page (`./identity.ts`).
  'kimlik-kurulmamis': () => resetIdentityState('not-configured'),
  'kimlik-hesap-yok': () => resetIdentityState('no-account'),
  'kimlik-yeniden-giris': () => resetIdentityState('sign-in-again'),
  'kimlik-oturum-bitti': () => resetIdentityState('session-ended'),
  'kimlik-kayitta-oturum-bitti': () => resetIdentityState('session-ends-on-write'),
  'kimlik-kurum-yok': () => resetIdentityState('no-organization'),
  /** The two sensitive writes are refused: the last sign-in is older than 300 seconds. */
  'kimlik-eski-giris': () => resetIdentityState('stale-sign-in'),
  /** A new application is saved, but the reply says that the service is down. */
  'kimlik-sonuc-bilinmiyor': () => resetIdentityState('unknown-result'),
  /** A return address or an invitation is saved some seconds after the reply "service is down". */
  'kimlik-gec-kayit': () => resetIdentityState('late-save'),
  'kimlik-eposta-siniri': () => resetIdentityState('mail-limit'),
  /** All workspace products are open for the sample user. */
  'urunler-acik': () => {
    mockState.products = SAMPLE_PRODUCTS.map((item) => ({ ...item }));
  },
  /** The product list comes 2 seconds late. */
  'urunler-gec': () => {
    mockState.products = SAMPLE_PRODUCTS.map((item) => ({ ...item }));
    mockState.productsReply = 'late';
  },
  /** The first product list request fails with 500. The retry succeeds. */
  'urunler-hata': () => {
    mockState.products = SAMPLE_PRODUCTS.map((item) => ({ ...item }));
    mockState.productsReply = 'fail-once';
  },
  /** The product module is closed or not installed: the server answers with 403. */
  'urunler-kapali': () => {
    mockState.products = null;
  },
  /** CW-P83: the signed-in user has no pending approvals. */
  'onay-yok': () => resetApprovalsState([]),
  /** The shell permission check never answers (CW-P63). */
  'erisim-bekliyor': () => {
    mockState.accessCheck = 'hold';
  },
  /** The first shell permission check fails with 500. The retry succeeds (CW-P63). */
  'erisim-hatasi': () => {
    mockState.accessCheck = 'fail-once';
  },
  /** Right-to-left pseudo language. Accepted only in the e2e build. */
  'dil-sahte-rtl': () => {
    mockState.userLanguage = 'ar-XB';
  },
  /** Tenant branding with a wide SVG logo and an emerald primary colour (G-67). */
  'kiraci-markasi': () => {
    mockState.branding = {
      logo_url: '/files/kiraci-logo.svg',
      primary_color: '#0a7d5a',
    };
  },
  /** Tenant branding with a low-contrast bright yellow primary colour (G-67 contrast fallback). */
  'kiraci-acik-renk': () => {
    mockState.branding = {
      logo_url: '/files/kiraci-logo.svg',
      primary_color: '#ffeb3b',
    };
  },
  /** Exposes open module sidebars in `get_bootstrap` for module activation tests (CW-P33). */
  'moduller-acik': () => {
    appModulesMockState.exposeSidebars = true;
  },
  /** Sample leads and opportunities with the CRM menu group (CW-P61, `./crm.ts`). */
  'crm-ornek': () => {
    crmMockState.enabled = true;
  },
  /** Country rule scenario for family-name-first ordering (CW-P18). */
  'ulke-jp': () => {
    mockState.bootLocale = {
      language_tag: 'tr-TR',
      language: 'tr',
      region: 'TR',
      time_zone: 'Asia/Tokyo',
      transaction_currency: 'TRY',
      billing_country: 'JP',
      measurement_system: 'metric',
      selected_market: 'TR',
      open_markets: ['TR'],
    };
  },
  // The next role profile write fails in one of four ways (CW-P77, `./user-admin.ts`).
  'rol-profili-yanit-kaybi': () => setAssignFault('lost-response'),
  'rol-profili-uygulanmadi': () => setAssignFault('not-applied'),
  'rol-profili-yetki-kalkti': () => setAssignFault('rights-removed'),
  'rol-profili-okuma-hatasi': () => setAssignFault('read-fails'),
};

function setAssignFault(fault: AssignFault): void {
  userAdminState.assignFault = fault;
}

function setSupportReport(change: Partial<typeof adminMockState.supportReport>): void {
  setRole('Tenant Admin');
  Object.assign(adminMockState.supportReport, change);
}

function setRole(role: string): void {
  const profile = PANEL_ROLE_PROFILES[role];
  if (!profile) return;
  mockState.roles = [...profile.roles];
  mockState.readableDocTypes = new Set(profile.readable);
}

function setLogout(outcome: LogoutOutcome): void {
  mockState.logoutOutcome = outcome;
}

/**
 * Reads the scenario name from session storage. Returns `null` if storage is missing or
 * unavailable.
 */
export function readMockScenario(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(MOCK_SCENARIO_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Applies the scenario. Returns `true` if the name is known. Unknown names are ignored. */
export function applyMockScenario(name: string | null): boolean {
  const apply = name ? SCENARIOS[name] : undefined;
  if (!apply) return false;
  apply();
  return true;
}
