/**
 * "Site and plan" demo page (CW-P35). Opens only in the e2e build at `/_demo/site-plan`.
 * `?lang=<tag>` sets the full BCP 47 language tag (for example `ru-RU`). The page uses the real plan
 * client of the live setting. In the e2e build the mock server answers for the sample Press origin.
 */
import { useEffect, useMemo } from 'react';

import { FALLBACK_LOCALE, resolveLanguage } from '@/app/locale';

import { ModuleProvider, type ModuleClient } from '../../runtime';
import { buildPlanLiveConfig } from '../live-config';
import SitePlanPage from '../Page';

export default function SitePlanDemoPage() {
  const languageTag = useMemo(
    () => new URLSearchParams(window.location.search).get('lang') || FALLBACK_LOCALE,
    [],
  );
  useEffect(() => {
    document.documentElement.lang = languageTag;
  }, [languageTag]);
  const client = useMemo<ModuleClient>(() => {
    const live = buildPlanLiveConfig();
    return live
      ? {
          subscription: () =>
            import('../subscription-client').then((m) => m.createSubscriptionClient(live)),
        }
      : {};
  }, []);
  return (
    <div className="shell-page" lang={languageTag}>
      <div className="shell-body">
        <ModuleProvider
          value={{
            tenant: 'example-site',
            user: 'example-user',
            mode: 'example',
            locale: resolveLanguage(languageTag),
            languageTag,
            profile: { fullName: 'Example Person', roles: ['Tenant Admin'] },
            client,
          }}
        >
          <SitePlanPage />
        </ModuleProvider>
      </div>
    </div>
  );
}
