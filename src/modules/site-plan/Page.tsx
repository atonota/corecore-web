import { Alert } from 'antd';
import { isReadOnly, useRoles } from '../access';
import { useMessage } from '@/app/locale';
import { ModuleFrame, Section } from '../shared';
import { PlanSlot } from './PlanDetail';
export default function SitePlanPage() {
  const m = useMessage();
  // Assistant roles only read this page (G-168, G-170). The server still rejects write requests.
  const readOnly = isReadOnly(useRoles());
  return (
    <ModuleFrame title={m('modules.common.sitePlan')}>
      {readOnly && <Alert type="info" message={m('modules.common.readOnlySection')} />}
      <Section title={m('modules.common.sites')}>
        <p>{m('modules.common.sitesUnavailable')}</p>
      </Section>
      <Section title={m('modules.common.plans')}>
        {/* The server contract is not ready (AJA-1731, AJA-1732). No data yet: the slot shows the unavailable text. */}
        <PlanSlot plans={undefined} />
      </Section>
    </ModuleFrame>
  );
}
