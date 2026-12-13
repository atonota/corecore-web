import { createContext, useContext } from 'react';

import { normalizePrimaryColor } from '@/design/tokens';

/**
 * Runtime tenant branding read from the shell bootstrap response (G-63, G-67).
 * `null` fields mean the tenant has not configured that item, so the product default stays active.
 */
export interface TenantBranding {
  logoUrl: string | null;
  primaryColor: string | null;
}

export const DEFAULT_TENANT_BRANDING: TenantBranding = {
  logoUrl: null,
  primaryColor: null,
};

/**
 * Same-origin public file path rule matching the backend `Branding.logo_url` contract:
 * must start with `/files/`, have no leading or trailing whitespace, no `..`, no `//`,
 * and no control characters, backslashes, query strings, fragments or percent encoding.
 */
const SAFE_LOGO_PATH = /^\/files\/[^\\?#%]+$/;

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function safeTenantLogoUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value !== value.trim() || hasControlChar(value)) return null;
  if (value.includes('..') || value.includes('//') || !SAFE_LOGO_PATH.test(value)) return null;
  return value;
}

/** Reads and validates `branding` from the bootstrap payload. Invalid fields fall back to `null`. */
export function readBootBranding(raw: unknown): TenantBranding {
  if (!raw || typeof raw !== 'object') return DEFAULT_TENANT_BRANDING;
  const record = raw as Record<string, unknown>;
  return {
    logoUrl: safeTenantLogoUrl(record['logo_url']),
    primaryColor: normalizePrimaryColor(
      typeof record['primary_color'] === 'string' ? record['primary_color'] : null,
    ),
  };
}

export interface TenantBrandingContextValue {
  branding: TenantBranding;
  setBranding: (next: TenantBranding) => void;
}

export const TenantBrandingContext = createContext<TenantBrandingContextValue>({
  branding: DEFAULT_TENANT_BRANDING,
  setBranding: () => undefined,
});

export function useTenantBranding(): TenantBranding {
  return useContext(TenantBrandingContext).branding;
}

export function useSetTenantBranding(): (next: TenantBranding) => void {
  return useContext(TenantBrandingContext).setBranding;
}
