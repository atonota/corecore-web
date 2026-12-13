import { useState } from 'react';

import { t } from '../messages';
import type { CommandMode } from '../sidebar/CommandBox';
import { workspaceText } from '../workspaceMessages';

interface WorkspaceIdentityProps {
  tenant?: string | undefined;
  environment: 'example' | 'live' | undefined;
  mode: CommandMode;
  logoUrl?: string | null | undefined;
}

export function WorkspaceIdentity({ tenant, environment, mode, logoUrl }: WorkspaceIdentityProps) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const showLogo = Boolean(logoUrl && failedLogo !== logoUrl);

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
            c
          </span>
        )}
        <span>corecore</span>
      </span>
      <dl className="shell-identity-fields">
        <div>
          <dt>{workspaceText.tenant}</dt>
          <dd>{tenant || workspaceText.unknownTenant}</dd>
        </div>
        <div className="shell-environment" data-environment={environment ?? 'pending'}>
          <dt>{workspaceText.environment}</dt>
          <dd>{workspaceText[environment ?? 'pending']}</dd>
        </div>
        <div>
          <dt>{workspaceText.mode}</dt>
          <dd>{t.command.modes[mode]}</dd>
        </div>
      </dl>
    </>
  );
}
