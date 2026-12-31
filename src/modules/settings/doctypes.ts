/**
 * Record types of the settings pages (G-97). Each is a single-record type (Frappe Single DocType).
 * In a single-record type the record name equals the type name.
 * This file is in the first load. So it holds names only.
 */
/** Safe general settings: language, time zone, formats, session duration, email domain and account. */
export const TENANT_SETTINGS_DOCTYPE = 'PLT Tenant Settings';
/** Tenant branding: logo and colour tokens. */
export const TENANT_BRANDING_DOCTYPE = 'PLT Tenant Branding';
