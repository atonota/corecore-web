import { ArrowClockwise } from '@phosphor-icons/react';
import { Button } from 'antd';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';

import { useMessage } from '@/app/locale';

import NotFoundPage from './NotFoundPage';
import { reloadPage } from './reloadPage';
import { StatusPage } from './StatusPage';

/**
 * Route error screen.
 * On a 404 response "page not found" appears.
 * Other errors mean the page could not load. For example, the page file did not arrive.
 * In that case the "Yeniden dene" (try again) button reloads the page.
 */
export function RouteErrorPage() {
  const error = useRouteError();
  const m = useMessage();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return (
    <StatusPage title={m('shell.pages.loadError')} text={m('shell.pages.loadErrorText')}>
      <Button type="primary" icon={<ArrowClockwise aria-hidden="true" />} onClick={reloadPage}>
        {m('shell.header.state.retry')}
      </Button>
    </StatusPage>
  );
}
