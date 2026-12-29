// CW-P40: the screen-specific chunk the shell loads while `VITE_SUPPORT_ACCESS` is on.
//
// It builds the live client for the Press origin and renders the band. The CSRF token is read
// from the page's `meta` element (`VITE_CSRF_META_NAME`, default `csrf-token`). This holds only
// when the panel is served from the Press origin; that access path is still open (see config.ts).
import { useMemo } from 'react';

import { readCsrfFromDocument } from '@/api/csrf';

import type { SupportSession } from '../screen-share/session';
import { createSupportAccessClient } from './client';
import { readSupportAccessConfig } from './config';
import SupportAccess from './SupportAccess';

export interface LiveSupportAccessProps {
  session?: SupportSession | null | undefined;
  onDrive?: (() => void) | undefined;
}

export default function LiveSupportAccess({ session, onDrive }: LiveSupportAccessProps) {
  const client = useMemo(() => {
    const config = readSupportAccessConfig({
      VITE_SUPPORT_ACCESS: import.meta.env.VITE_SUPPORT_ACCESS,
      VITE_SITE_MANAGER_URL: import.meta.env.VITE_SITE_MANAGER_URL,
      DEV: import.meta.env.DEV,
    });
    if (!config) return null;
    const metaName = import.meta.env.VITE_CSRF_META_NAME?.trim() || 'csrf-token';
    return createSupportAccessClient({
      origin: config.origin,
      csrfToken: () => readCsrfFromDocument(document, metaName),
    });
  }, []);
  if (!client) return null;
  return <SupportAccess client={client} session={session} onDrive={onDrive} />;
}
