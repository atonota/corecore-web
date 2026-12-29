import { Alert } from 'antd';
import { useCallback } from 'react';
import { pressAccountDeletionUrl, readSiteManagerConfig } from '../../api';
import { deletionState, parseProfile, safeIdentityUrl } from '../contracts';
import { useMessage } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';
import { useModule } from '../context';
import { useRead } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import { GuardianConsent } from '../settings/GuardianConsent';
import { DensitySetting } from '../settings/DensitySetting';
import { LinkedAccounts } from './LinkedAccounts';

function DeletionHandoff() {
  const env = useModule();
  const m = useMessage();
  let url: string | undefined;
  let status: 'pending' | 'submitted' | 'reauthenticate' | undefined;
  if (env?.siteManagerOrigin) {
    try {
      const press = readSiteManagerConfig({ VITE_SITE_MANAGER_URL: env.siteManagerOrigin });
      if (press) url = pressAccountDeletionUrl(press);
    } catch {
      /* Invalid configuration keeps deletion unavailable. */
    }
  }
  if (env?.accountDeletionStatus !== undefined) {
    try {
      status = deletionState(env.accountDeletionStatus);
    } catch {
      /* Never infer completion from an invalid result. */
    }
  }
  return (
    <Section title={m('modules.delete.title')}>
      <Alert type="warning" message={m('modules.delete.warning')} />
      {status === 'pending' ? (
        <p role="status">{m('modules.delete.pending')}</p>
      ) : status === 'submitted' ? (
        <p role="status">{m('modules.delete.submitted')}</p>
      ) : url ? (
        <a className="tlink" href={url}>
          {m('modules.delete.handoff')}
        </a>
      ) : (
        <p>{m('modules.common.unavailable')}</p>
      )}
    </Section>
  );
}
function AccountProfile() {
  const env = useModule();
  const m = useMessage();
  const names = useDisplayNames();
  const get = env?.client?.getProfile;
  const load = useCallback(
    async (signal: AbortSignal) => {
      const profile = parseProfile(await get?.({ signal }));
      if (profile.name !== env?.user) throw new Error('invalid_response');
      return profile;
    },
    [get, env?.user],
  );
  const read = useRead(!env?.profile && get ? load : null, 'profile');
  const renderProfile = (profile: {
    fullName: string;
    roles: readonly string[];
    truncated?: boolean;
  }) => (
    <dl>
      <dt>{m('modules.common.user')}</dt>
      <dd>{profile.fullName}</dd>
      <dt>{m('modules.common.roles')}</dt>
      <dd>
        {profile.truncated
          ? m('modules.common.rolesTruncated')
          : profile.roles.map(names.role).join(', ') || m('modules.common.notProvided')}
      </dd>
    </dl>
  );
  return (
    <Section title={m('modules.common.profile')}>
      {env?.profile ? (
        renderProfile(env.profile)
      ) : (
        <ResourceView state={read.state} retry={read.refresh}>
          {renderProfile}
        </ResourceView>
      )}
    </Section>
  );
}
export default function AccountPage() {
  const env = useModule();
  const m = useMessage();
  let securityUrl: string | undefined;
  if (env?.accountSecurityUrl && env.identityRealmUrl) {
    try {
      securityUrl = safeIdentityUrl(env.accountSecurityUrl, env.identityRealmUrl);
    } catch {
      /* Hide an untrusted destination. */
    }
  }
  return (
    <ModuleFrame title={m('modules.common.account')}>
      <GuardianConsent />
      <AccountProfile />
      <LinkedAccounts />
      {/* Screen density is the user's own choice. Every user can open this page (CW-P26). */}
      <DensitySetting />
      <Section title={m('modules.common.sessions')}>
        <p>{m('modules.common.sessionsUnavailable')}</p>
      </Section>
      <Section title={m('modules.common.security')}>
        {securityUrl ? (
          <a className="tlink" href={securityUrl}>
            {m('modules.common.openSecurity')}
          </a>
        ) : (
          <p>{m('modules.common.securityUnavailable')}</p>
        )}
      </Section>
      <DeletionHandoff />
    </ModuleFrame>
  );
}
