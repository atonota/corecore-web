// Mock server scenarios chosen by browser tests.
// The mock server runs in the browser. Playwright's `page.route` does not see these requests.
// So the test writes a scenario name to `sessionStorage` before the page opens. Example:
//   await page.addInitScript(() => sessionStorage.setItem('atonota.mock-senaryo', 'cikis-hatasi'));
// The mock server reads this name on start. This file is bundled only with the mock server.
import { adminMockState } from './admin';
import { customizationMockState } from './customization';
import { PANEL_ROLE_PROFILES, SAMPLE_LONG_LEAVE_TYPE, sampleSecondOpenLeave } from './fixtures';
import { type LogoutOutcome, mockState } from './handlers';

export const MOCK_SCENARIO_KEY = 'atonota.mock-senaryo';

const SCENARIOS: Record<string, () => void> = {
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
  /** The provider save and test endpoints return a rate limit (429 `gateway_busy`). */
  'saglayici-mesgul': () => {
    mockState.providerBusy = true;
  },
  // Signed out with no enabled platform. Only the AtonotA Login button shows.
  'platform-yok': () => {
    mockState.signedIn = false;
    mockState.loginProviders = [];
  },
  // Four panel roles (AJA-831). The scenario changes the boot data roles and the readable types.
  'rol-tenant-admin': () => setRole('Tenant Admin'),
  'rol-tenant-admin-assistant': () => setRole('Tenant Admin Assistant'),
  'rol-reseller-admin': () => setRole('Reseller Admin'),
  'rol-reseller-assistant': () => setRole('Reseller Assistant'),
  // The home page has two pending leave requests.
  'ana-sayfa-iki-bekleyen': () => {
    mockState.leaves.set(sampleSecondOpenLeave.name, { ...sampleSecondOpenLeave });
  },
  // The home page has no pending leave requests. Open applications are removed from the list.
  'ana-sayfa-bos': () => {
    for (const leave of [...mockState.leaves.values()]) {
      if (leave.status === 'Open') mockState.leaves.delete(leave.name);
    }
  },
  // The form lists a third leave type. Its name is one long word with no space (AJA-4833).
  'izin-uzun-tur-adi': () => {
    mockState.leaveBalances[SAMPLE_LONG_LEAVE_TYPE] = 5;
  },
  /** The first help request gets a server error (500). Later requests get a response. */
  'yardim-ilk-istek-hatasi': () => {
    mockState.helpFailures = 1;
  },
  /** The help of the `title` field carries long text and one long word (AJA-6426). */
  'yardim-uzun-metin': () => {
    mockState.longFieldHelp = true;
  },
  /** The home page summary endpoint returns a server error (500). */
  'ana-sayfa-hata': () => {
    mockState.home.failure = true;
  },
  /**
   * The summary gives pending requests an old version, as if the record changed meanwhile.
   * An approve or reject request with this version gets a conflict (417 `TimestampMismatchError`).
   */
  'ana-sayfa-eski-surum': () => {
    mockState.home.staleVersions = true;
  },
  /**
   * The role matrix asks for "Reseller Customer Link" at the start. In this scenario the type is
   * not on the server and the role permission endpoint answers with 404 (AJA-3947).
   */
  'rol-matrisi-eksik-tur': () => {
    adminMockState.missingDoctypes.add('Reseller Customer Link');
  },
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
  /** Right-to-left pseudo language. Accepted only in the e2e build. */
  'dil-sahte-rtl': () => {
    mockState.userLanguage = 'ar-XB';
  },
};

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
