import { useState } from 'react';

import { useMessage, type MessageKey } from '@/app/locale';

import { COMMAND_MODE_KEYS, type CommandMode } from '../commandMode';

/** Name of each environment. Without boot data the environment is still being checked. */
const ENVIRONMENT_KEYS = {
  example: 'shell.workspace.example',
  live: 'shell.workspace.live',
  pending: 'shell.workspace.pending',
} as const satisfies Record<string, MessageKey>;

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
        <span translate="no">corecore</span>
      </span>
      <dl className="shell-identity-fields">
        <div>
          <dt>{m('shell.workspace.tenant')}</dt>
          <dd>{tenant || m('shell.workspace.unknownTenant')}</dd>
        </div>
        <div className="shell-environment" data-environment={environment ?? 'pending'}>
          <dt>{m('shell.workspace.environment')}</dt>
          <dd>{m(ENVIRONMENT_KEYS[environment ?? 'pending'])}</dd>
        </div>
        <div>
          <dt>{m('shell.workspace.mode')}</dt>
          <dd>{m(mode === 'menu' ? 'shell.nav.drawer' : COMMAND_MODE_KEYS[mode])}</dd>
        </div>
      </dl>
    </>
  );
}
