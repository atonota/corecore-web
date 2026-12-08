import type { ComponentType } from 'react';

import {
  HR_SETTINGS_DOCTYPE,
  TENANT_BRANDING_DOCTYPE,
  TENANT_SETTINGS_DOCTYPE,
} from './settings/doctypes';

/**
 * Feature flag of a module (G-106). The server gate decides with the site's subscription.
 * `operation: 'write'` marks a page that only writes. Example: the new leave request form.
 */
export interface FeatureFlag {
  app: string;
  feature: string;
  operation?: 'write';
}
/** The leave pages belong to the `leave` feature of the HR app. */
const LEAVE_FEATURE = { app: 'hrms_tr', feature: 'leave' } as const;

export interface ModuleRegistration {
  id: string;
  path: string;
  label: { en: string; tr: string };
  /**
   * DocType names the page reads. The menu shows the page only if all are readable (G-94).
   * The server reports read permission. The code holds no role names.
   * Example: the "Leave requests" page reads `Leave Application` records.
   */
  requires?: readonly string[];
  /**
   * If any of these DocType names is readable, the page is hidden from the menu (G-169, G-170).
   * Example: a reseller account can read `Reseller Customer Link`. It sees no tenant pages.
   * The server decides via the reseller customer list endpoint (AJA-945). No role names in code.
   */
  excludes?: readonly string[];
  /**
   * The page opens by the server's decision for this flag. A read-only application shows the upgrade call.
   * The gate code downloads with the page, not in the first load.
   */
  feature?: FeatureFlag;
  /** The shell only calls load after navigation. Importing this registry loads no screen. */
  load: () => Promise<{ default: ComponentType }>;
}
/**
 * The record type that links a reseller to a customer tenant (G-169).
 * In the menu it marks a reseller account.
 * The shell does not ask the meta endpoint about this type.
 * That endpoint returns 403 for it even to resellers (AJA-945).
 * If the reseller customer list endpoint returns 200, the shell counts this name as readable.
 * Tenant pages are then hidden from the reseller.
 */
export const RESELLER_LINK_DOCTYPE = 'Reseller Customer Link';
/** Leave page addresses. The home page and the leave list open the form at `create`. */
export const LEAVE_PATHS = { list: '/hr', create: '/hr/new' } as const;

/** Tenant pages are hidden for a reseller account. */
const TENANT_ONLY = [RESELLER_LINK_DOCTYPE] as const;

const registrations: readonly ModuleRegistration[] = [
  {
    id: 'account',
    path: '/account',
    label: { en: 'Account', tr: 'Hesap' },
    load: () => import('./account/Page'),
  },
  {
    id: 'administration',
    path: '/administration',
    label: { en: 'Administration', tr: 'Yönetim' },
    excludes: TENANT_ONLY,
    load: () => import('./administration/Page'),
  },
  {
    // A subpage of the administration section. Its code downloads only when this page opens.
    id: 'ai-providers',
    path: '/administration/ai-providers',
    label: { en: 'AI providers', tr: 'Yapay zekâ sağlayıcıları' },
    // The page reads lists of these three types (`src/api/provider-client.ts`, `AI_DOCTYPES`).
    requires: ['PLT AI API', 'PLT AI Account', 'PLT AI Provider'],
    excludes: TENANT_ONLY,
    load: () => import('./ai-providers/Page'),
  },
  {
    id: 'hr',
    path: LEAVE_PATHS.list,
    label: { en: 'Leave requests', tr: 'İzin talepleri' },
    requires: ['Leave Application'],
    excludes: TENANT_ONLY,
    feature: LEAVE_FEATURE,
    load: () => import('./hr/Page'),
  },
  {
    // New leave request form. The code downloads only when the form opens.
    id: 'hr-new',
    path: LEAVE_PATHS.create,
    label: { en: 'New leave request', tr: 'Yeni izin talebi' },
    requires: ['Leave Application'],
    excludes: TENANT_ONLY,
    feature: { ...LEAVE_FEATURE, operation: 'write' },
    load: () => import('./hr/NewLeavePage'),
  },
  {
    id: 'site-plan',
    path: '/site-plan',
    label: { en: 'Site and plan', tr: 'Site ve plan' },
    load: () => import('./site-plan/Page'),
  },
  {
    id: 'ai-operations',
    path: '/ai-operations',
    label: { en: 'AI operations', tr: 'Yapay zekâ işlemleri' },
    excludes: TENANT_ONLY,
    load: () => import('./ai-operations/Page'),
  },
  {
    // Tenant settings (G-97). Language, time zone, formats, session duration and e-mail info.
    // The form is drawn from the type's schema. The server puts only safe fields in this type.
    id: 'settings',
    path: '/settings',
    label: { en: 'General settings', tr: 'Genel ayarlar' },
    requires: [TENANT_SETTINGS_DOCTYPE],
    excludes: TENANT_ONLY,
    load: () => import('./settings/SettingsRecord').then((m) => ({ default: m.GeneralPage })),
  },
  {
    // Tenant branding (G-97): logo and colour tokens.
    id: 'settings-branding',
    path: '/settings/branding',
    label: { en: 'Branding', tr: 'Marka' },
    requires: [TENANT_BRANDING_DOCTYPE],
    excludes: TENANT_ONLY,
    load: () => import('./settings/SettingsRecord').then((m) => ({ default: m.BrandingPage })),
  },
  {
    // App settings type (G-97). Example: the settings of the HR app.
    id: 'settings-hr',
    path: '/settings/hr',
    label: { en: 'HR settings', tr: 'İK ayarları' },
    requires: [HR_SETTINGS_DOCTYPE],
    excludes: TENANT_ONLY,
    load: () => import('./settings/SettingsRecord').then((m) => ({ default: m.HrSettingsPage })),
  },
  {
    // G-97 part 3: import, export and the KVKK personal data request.
    // The server returns the record type list by permission. The KVKK request is open to every tenant user.
    // A reseller account does not transfer tenant data; the page does not appear in the reseller menu.
    id: 'data-transfer',
    path: '/data-transfer',
    label: { en: 'Data transfer', tr: 'Veri aktarımı' },
    excludes: TENANT_ONLY,
    load: () => import('./data-transfer/Page'),
  },
  {
    // The reseller's linked customers (G-169, G-170). A tenant account cannot read the link record.
    id: 'customers',
    path: '/customers',
    label: { en: 'Customers', tr: 'Müşteriler' },
    requires: [RESELLER_LINK_DOCTYPE],
    load: () => import('./customers/Page'),
  },
];

/** A page with a flag loads inside its gate. Pages without a flag load as they are. */
export const moduleRegistrations: readonly ModuleRegistration[] = registrations.map((entry) => {
  const { feature, load } = entry;
  if (!feature) return entry;
  return {
    ...entry,
    load: async () => {
      const [gate, page] = await Promise.all([import('./feature-page'), load()]);
      return { default: gate.withFeatureGate(feature, page.default) };
    },
  };
});
