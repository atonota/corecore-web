import { Alert } from 'antd';
import { isReadOnly, useRoles } from '../access';
import { useMessage } from '@/app/locale';
import { ModuleFrame, Section } from '../shared';
import { SubscriptionView } from './SubscriptionView';
export default function SitePlanPage() {
  const m = useMessage();
  // Assistant roles only read this page (G-168, G-170). The server still rejects write requests.
  const roles = useRoles();
  const readOnly = isReadOnly(roles);
  return (
    <ModuleFrame title={m('modules.common.sitePlan')}>
      {readOnly && <Alert type="info" message={m('modules.common.readOnlySection')} />}
      <Section title={m('modules.common.sites')}>
        <p>{m('modules.common.sitesUnavailable')}</p>
      </Section>
      {/* CW-P35: plans and the subscription come from Press. Write buttons wait for the roles. */}
      <SubscriptionView readOnly={readOnly || roles === undefined} />
    </ModuleFrame>
  );
}
