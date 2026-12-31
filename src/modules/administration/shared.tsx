import { Alert } from 'antd';
import type { ReactNode } from 'react';
import type { Resource } from '../data';
import { useMessage } from '@/app/locale';
import { ResourceView } from '../shared';

/** Shared read view. If the server returns 403, the section shows the "no permission" box. */
export function AdminResource<T>({
  state,
  retry,
  children,
}: {
  state: Resource<T>;
  retry: () => void;
  children: (data: T) => ReactNode;
}) {
  const m = useMessage();
  if (state.status === 'error' && state.error === 'forbidden')
    return (
      <Alert
        role="alert"
        type="warning"
        message={m('modules.common.noSectionAccess')}
        description={m('modules.common.askAdmin')}
      />
    );
  return (
    <ResourceView state={state} retry={retry}>
      {children}
    </ResourceView>
  );
}
