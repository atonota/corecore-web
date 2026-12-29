import { useState } from 'react';
import {
  applyTermsToRecord,
  localeBundle,
  useLanguage,
  useMessage,
  useTenantTerms,
} from '@/app/locale';

import { COMMAND_MODE_KEYS, type CommandMode } from '../commandMode';
import { workspaceMessages } from '../workspaceMessages';

interface WorkspaceIdentityProps {
  tenant?: string | undefined;
  environment: 'example' | 'live' | undefined;
  mode: CommandMode | 'menu';
  logoUrl?: string | null | undefined;
}

export function WorkspaceIdentity({ tenant, environment, mode, logoUrl }: WorkspaceIdentityProps) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const showLogo = Boolean(logoUrl && failedLogo !== logoUrl);
  const m = useMessage();
  const language = useLanguage();
  const terms = useTenantTerms();
  const text = applyTermsToRecord(
    workspaceMessages[language],
    workspaceMessages.en,
    terms,
    localeBundle(language).intl,
    'shell',
  );
  return (
    <>
      <span className="shell-brand">
        {showLogo && logoUrl ? (
          <img
            className="shell-logo-img"
            src={logoUrl}
            alt=""
            onError={() => setFailedLogo(logoUrl)}
          />
        ) : (
          <span className="shell-logo" aria-hidden="true" translate="no">
            {/* ui-text-gate: allow sahip=shell-header neden=Brand monogram is the same in every language */}
            c
          </span>
        )}
        {/* ui-text-gate: allow sahip=shell-header neden=Product name is the same in every language */}
        <span>corecore</span>
      </span>
      <dl className="shell-identity-fields">
        <div>
          <dt>{text.tenant}</dt>
          <dd>{tenant || text.unknownTenant}</dd>
        </div>
        <div className="shell-environment" data-environment={environment ?? 'pending'}>
          <dt>{text.environment}</dt>
          <dd>{text[environment ?? 'pending']}</dd>
        </div>
        <div>
          <dt>{text.mode}</dt>
          <dd>{m(mode === 'menu' ? 'shell.nav.drawer' : COMMAND_MODE_KEYS[mode])}</dd>
        </div>
      </dl>
    </>
  );
}
