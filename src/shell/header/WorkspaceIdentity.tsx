import { useState } from 'react';

import { useMessage } from '@/app/locale';

import type { CommandMode } from '../sidebar/CommandBox';

interface WorkspaceIdentityProps {
  tenant?: string | undefined;
  environment: 'example' | 'live' | undefined;
  mode: CommandMode;
  logoUrl?: string | null | undefined;
}

export function WorkspaceIdentity({ tenant, environment, mode, logoUrl }: WorkspaceIdentityProps) {
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const showLogo = Boolean(logoUrl && failedLogo !== logoUrl);
  const m = useMessage();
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
            {/* ui-text-gate: allow sahip=CW-P2 neden=The logo letter is a picture, not a word to translate */}
            c
          </span>
        )}
        {/* ui-text-gate: allow sahip=CW-P2 neden=The product name is the same in every language */}
        <span translate="no">corecore</span>
      </span>
      <dl className="shell-identity-fields">
        <div>
          <dt>{m('shell.workspace.tenant')}</dt>
          <dd>{tenant || m('shell.workspace.unknownTenant')}</dd>
        </div>
        <div className="shell-environment" data-environment={environment ?? 'pending'}>
          <dt>{m('shell.workspace.environment')}</dt>
          <dd>{m(`shell.workspace.${environment ?? 'pending'}`)}</dd>
        </div>
        <div>
          <dt>{m('shell.workspace.mode')}</dt>
          <dd>{m(`shell.command.modes.${mode}`)}</dd>
        </div>
      </dl>
    </>
  );
}
