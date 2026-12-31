import { Alert } from 'antd';
import { useMessage } from '@/app/locale';
import { ModuleFrame } from '../shared';

/** AI contract: the disabled route loads only the notice and never requests customer data. */
export default function Disconnected() {
  const m = useMessage();
  return (
    <ModuleFrame title={m('operator.search.pageTitle')} showContext={false}>
      <Alert type="info" message={m('operator.live.off')} />
    </ModuleFrame>
  );
}
