/**
 * Operator page (CW-P37). Without `?customer=` it is the customer search. With it, it is the
 * read-only Customer 360 view of that team. Data comes only from the Press operator endpoints.
 * The shell opens this page only for the operator role; Press checks the role on every request.
 */
import { Alert } from 'antd';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import { useModule } from '../context';
import { useRead } from '../data';
import { ModuleFrame, ResourceView } from '../shared';
import { CustomerView } from './CustomerView';
import { CustomerSearch } from './CustomerSearch';
import './operator.css';

export default function OperatorPage() {
  const env = useModule();
  const m = useMessage();
  const [params] = useSearchParams();
  const team = params.get('customer');
  const loadClient = env?.client?.operator;
  const load = useCallback(async () => {
    if (!loadClient) throw new Error('unavailable');
    return loadClient();
  }, [loadClient]);
  const client = useRead(loadClient ? load : null, 'operator-client');
  const title = team ? m('operator.customer.title') : m('operator.search.pageTitle');
  return (
    <ModuleFrame title={title} showContext={false}>
      {!loadClient ? (
        <Alert type="info" message={m('operator.live.off')} />
      ) : (
        <ResourceView state={client.state} retry={client.refresh}>
          {(operator) =>
            team ? (
              <CustomerView client={operator} team={team} />
            ) : (
              <CustomerSearch client={operator} />
            )
          }
        </ResourceView>
      )}
    </ModuleFrame>
  );
}
