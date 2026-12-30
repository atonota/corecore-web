/**
 * Operator page (CW-P37). Without `?customer=` it is the customer search. With it, it is the
 * read-only Customer 360 view of that team. Data comes only from the Press operator endpoints.
 * The shell opens this page only for the operator role; Press checks the role on every request.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import { useModule } from '../context';
import { useRead } from '../data';
import { ModuleFrame, ResourceView } from '../shared';
import { CustomerView } from './CustomerView';
import { CustomerSearch } from './CustomerSearch';
import Disconnected from './Disconnected';
import './operator.css';

export default function OperatorPage() {
  const env = useModule();
  const m = useMessage();
  const [params] = useSearchParams();
  const team = params.get('customer');
  // AI contract: the last opened team gets the focus back on the search results, also after the
  // browser back button. The search consumes it once.
  const returnTo = useRef<string | null>(null);
  useEffect(() => {
    if (team) returnTo.current = team;
  }, [team]);
  const loadClient = env?.client?.operator;
  const load = useCallback(async () => {
    if (!loadClient) throw new Error('unavailable');
    return loadClient();
  }, [loadClient]);
  const client = useRead(loadClient ? load : null, 'operator-client');
  if (!loadClient) return <Disconnected />;
  const title = team ? m('operator.customer.title') : m('operator.search.pageTitle');
  return (
    <ModuleFrame title={title} showContext={false}>
      <ResourceView state={client.state} retry={client.refresh}>
        {(operator) =>
          team ? (
            <CustomerView client={operator} team={team} />
          ) : (
            <CustomerSearch client={operator} returnTo={returnTo} />
          )
        }
      </ResourceView>
    </ModuleFrame>
  );
}
