import { ArrowClockwise, WarningCircle } from '@phosphor-icons/react';
import { Button } from 'antd';
import type { ComponentType } from 'react';

import { ModuleProvider } from '@/modules';

import { useMessage } from '@/app/locale';

import { useShellAccess } from '../access';
import { moduleAllowed } from '../nav';
import { isOperatorPath } from '../operator-mode';
import { useViewData } from '../view-data';

function Note({ text }: { text: string }) {
  return (
    <div className="shell-page">
      <div className="shell-body">
        <p role="status">{text}</p>
      </div>
    </div>
  );
}

/** The permission check did not finish. The page stays closed and offers a new check. */
function CheckFailed({ retry }: { retry: (() => void) | undefined }) {
  const m = useMessage();
  return (
    <div className="shell-page">
      <div className="shell-body">
        <div className="shell-hd-err" role="alert">
          <WarningCircle aria-hidden="true" />
          <span>{m('shell.page.checkFailed')}</span>
          {retry && (
            <Button icon={<ArrowClockwise aria-hidden="true" />} onClick={retry}>
              {m('collection.state.retry')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

const BILLING_PATH = '/billing';

/**
 * Opens a module page inside `ModuleProvider`.
 * The app entry provides the environment via the `viewData.modules` field.
 * Without the environment the page does not open. It shows a status message instead.
 * The page goes through the same permission gate as the menu (G-94, G-169). If the gate is closed, a permission note appears.
 * The page's box scrolls in the wide layout, like `.shell-body` does for the shell's own pages.
 * The gate only shapes the screen. The server still checks permission on every request.
 */
export function ModuleBoundary({ page: Page, path }: { page: ComponentType; path?: string }) {
  const m = useMessage();
  const env = useViewData()?.modules;
  const access = useShellAccess();
  if (!env) return <Note text={m('shell.page.noModuleEnvironment')} />;
  if (access && !access.ready) return <Note text={m('shell.page.checkingAccess')} />;
  if (access && path !== undefined && !moduleAllowed(path, access.readable)) {
    if (path === BILLING_PATH && access.billing === 'pending')
      return <Note text={m('shell.page.checkingAccess')} />;
    // The person is not refused here: the invoices are not connected in this build (CW-P34-D).
    if (path === BILLING_PATH && access.billing === 'off')
      return <Note text={m('billing.live.off')} />;
    if (path === BILLING_PATH && access.billing === 'failed')
      return <CheckFailed retry={access.retry} />;
    // CW-P37: a network error is not a refusal of the operator role.
    if (isOperatorPath(path) && access.operatorFailed) return <CheckFailed retry={access.retry} />;
    return <Note text={m('shell.page.denied')} />;
  }
  const refresh = env.refreshNavigation ?? access?.refresh;
  const value =
    refresh && env.refreshNavigation !== refresh ? { ...env, refreshNavigation: refresh } : env;
  return (
    <ModuleProvider value={value}>
      <div className="shell-scroll">
        <Page />
      </div>
    </ModuleProvider>
  );
}
