import type { ComponentType } from 'react';

import { TENANT_BRANDING_DOCTYPE, TENANT_SETTINGS_DOCTYPE } from './settings/doctypes';

export interface ModuleRegistration {
  id: string;
  /** Applies to record routes whose module segment matches this registration's id. */
  recordLayout?: 'side' | 'tab' | 'page';
  path: string;
  label: { en: string; tr: string };
  /**
   * DocType names the page reads. The menu shows the page only if all are readable (G-94).
   * The server reports read permission. The code holds no role names.
   */
  requires?: readonly string[];
  /**
   * If any of these DocType names is readable, the page is hidden from the menu (G-169, G-170).
   * Example: a reseller account can read `Reseller Customer Link`. It sees no tenant pages.
   * The server decides via the reseller customer list endpoint (AJA-945). No role names in code.
   */
  excludes?: readonly string[];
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
/**
 * Billing permission (CW-P34). It is not a DocType. It is `allow_billing` of the person's Press role.
 * The shell counts this name as readable only if Press says so (`loadBillingAccess`).
 * The shell does not ask the definition endpoint about this name.
 */
export const BILLING_ACCESS = 'billing:allow_billing';
/**
 * Operator permission (CW-P37). It is not a DocType. The shell counts it as readable only if the
 * person's roles hold the operator role (`operator/model.ts`, `OPERATOR_ROLE`).
 * The shell does not ask the definition endpoint about this name.
 */
export const OPERATOR_ACCESS = 'operator:ops_billing';

/** Tenant pages are hidden for a reseller account. */
const TENANT_ONLY = [RESELLER_LINK_DOCTYPE] as const;

export const moduleRegistrations: readonly ModuleRegistration[] = [
  {
    id: 'account',
    path: '/account',
    label: { en: 'Account', tr: 'Hesap' },
    load: () => import('./account/Page'),
  },
  {
    id: 'administration',
    recordLayout: 'tab',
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
    // Sub-page under Administration (G-97 part 2). The chunk downloads only when this page opens.
    id: 'customization',
    path: '/administration/customization',
    label: { en: 'Customisation', tr: 'Özelleştirme' },
    // The gate checks read permission on these two types (`./customization/model.ts`, `CUSTOMIZATION_DOCTYPES`).
    // The server does not grant `Property Setter` read access to `Tenant Admin` (AJA-2516).
    requires: ['Custom Field', 'Workspace'],
    excludes: TENANT_ONLY,
    load: () => import('./customization/Page'),
  },
  {
    // Installed module list, activation checks, setup and removal preview (CW-P33).
    id: 'app-modules',
    path: '/administration/modules',
    label: { en: 'Modules', tr: 'Modüller' },
    excludes: TENANT_ONLY,
    load: () => import('./app-modules/Page'),
  },
  {
    // Panel coverage matrix (CW-P157): allowed menus, package screens and actions against the panel.
    id: 'panel-coverage',
    path: '/administration/coverage',
    label: { en: 'Panel coverage', tr: 'Panel kapsamı' },
    excludes: TENANT_ONLY,
    load: () => import('./app-modules/CoveragePage'),
  },
  {
    // Applications that sign people in through the identity service. The menu hides the page from
    // reseller accounts, like "Administration". The server refuses everyone else who may not use it.
    id: 'identity',
    path: '/identity',
    label: { en: 'Identity', tr: 'Kimlik' },
    excludes: TENANT_ONLY,
    load: () => import('./identity/Page'),
  },
  {
    // The user's Insights dashboards (CW-P92). Editing opens the Insights editor in the same session.
    // Insights decides which dashboards and rows the user may read (CC-P434).
    id: 'dashboards',
    path: '/dashboards',
    label: { en: 'Dashboards', tr: 'Panolar' },
    excludes: TENANT_ONLY,
    load: () => import('./dashboards/Page'),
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
    // Invoices from Press (CW-P34): the invoice list, the upcoming invoice and the PDF link.
    // Only a person whose Press role allows billing sees the page.
    id: 'billing',
    path: '/billing',
    label: { en: 'Invoices', tr: 'Faturalar' },
    requires: [BILLING_ACCESS],
    excludes: TENANT_ONLY,
    load: () => import('./billing/Page'),
  },
  {
    // Party account (CW-P59): invoices, payments and the server's outstanding amount per party.
    id: 'party-account',
    path: '/party-account',
    label: { en: 'Party account', tr: 'Cari hesap' },
    requires: ['Payment Entry'],
    excludes: TENANT_ONLY,
    load: () => import('./party-account/Page'),
  },
  {
    // The reseller's linked customers (G-169, G-170). A tenant account cannot read the link record.
    id: 'customers',
    path: '/customers',
    label: { en: 'Customers', tr: 'Müşteriler' },
    requires: [RESELLER_LINK_DOCTYPE],
    load: () => import('./customers/Page'),
  },
  {
    // Operator mode (CW-P37): customer search and the read-only Customer 360 view.
    // Only a person with the operator role sees the page. Tenant pages are hidden in this mode.
    id: 'operator',
    path: '/operator',
    label: { en: 'Operator', tr: 'Operatör' },
    requires: [OPERATOR_ACCESS],
    load: () =>
      import.meta.env.VITE_OPERATOR_LIVE === 'on'
        ? import('./operator/Page')
        : import('./operator/Disconnected'),
  },
];
