import { Button, Dropdown } from 'antd';
import { useEffect, useRef, useState } from 'react';

import { translate } from '@/app/locale';
import { ActionDialog } from '@/components/dialog';

import type { RecordDataAdapter, RecordLocale, RecordModuleAction } from './types';

interface RecordActionsMenuProps {
  doctype: string;
  name: string;
  locale: RecordLocale;
  list: NonNullable<RecordDataAdapter['listRecordActions']>;
}

/**
 * Record menu for permitted module actions (CW-P188). Each action asks first. The dialog stays
 * open with a busy button while the call runs. A busy button ignores presses, so a second press
 * never sends a second call.
 */
export function RecordActionsMenu({ doctype, name, locale, list }: RecordActionsMenuProps) {
  const [actions, setActions] = useState<readonly RecordModuleAction[]>([]);
  const [asked, setAsked] = useState<RecordModuleAction>();
  // `[ok]` of the last run, `[]` before the first run, and undefined while a call runs.
  const [runs, setRuns] = useState<boolean[] | undefined>([]);
  const box = useRef<HTMLSpanElement>(null);
  const more = translate(locale, 'shell.header.more');

  useEffect(() => {
    if (!runs) return;
    const controller = new AbortController();
    const { signal } = controller;
    // A notice that cannot be read offers no action.
    list(doctype, 'record', { signal }).then(setActions, () => signal.aborted || setActions([]));
    return () => controller.abort();
    // Each run reads the notice again: an action that lost its permission or module leaves.
    // The notice lists actions per doctype, so another record name needs no new read. A language
    // change gives a new but equal `list`; it must not read the notice again (CW-P76).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctype, runs]);

  // Focus goes back to the menu button. When the menu left, the error message takes it.
  const close = () => {
    setAsked(undefined);
    requestAnimationFrame(() =>
      box.current?.querySelector<HTMLElement>('button,[role=alert]')?.focus(),
    );
  };

  const confirm = async (action: RecordModuleAction) => {
    setRuns(undefined);
    setRuns([
      await action.run([name]).then(
        () => true,
        () => false,
      ),
    ]);
    close();
  };

  return (
    <span ref={box}>
      {actions.length > 0 && (
        <Dropdown
          trigger={['click']}
          // The first item takes focus when the menu opens, so arrows and Enter pick an action.
          autoFocus
          menu={{
            items: actions.map((action, key) => ({ key, label: action.title })),
            onClick: ({ key }) => setAsked(actions[+key]),
          }}
        >
          <Button>{more}</Button>
        </Dropdown>
      )}
      {runs?.[0] === false && (
        <span role="alert" tabIndex={-1}>
          {translate(locale, 'record.moduleActionFailed')}
        </span>
      )}
      {asked && (
        <ActionDialog
          open
          title={more}
          confirmLabel={asked.title}
          cancelLabel={translate(locale, 'record.keepAction')}
          loading={!runs}
          onCancel={() => runs && close()}
          onConfirm={() => void confirm(asked)}
        />
      )}
    </span>
  );
}
