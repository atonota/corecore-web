import { useContext, useEffect, type RefObject } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router-dom';

import { translate } from '@/app/locale';
import { ActionDialog } from '@/components/dialog';
import { formatRecordMessage } from './messages';
import type { RecordLocale } from './types';

/** Local decision only. No draft values or field references go to a model or storage. */
interface GuardProps {
  /** Only the number of changed fields is exposed to the message. */
  count: number;
  locale: RecordLocale;
  /** Focus belongs to the current record instance. */
  field: RefObject<HTMLElement>;
}

/** Only the panel data router can resume a blocked history entry. */
export function RecordLeaveGuard(props: GuardProps) {
  const router = useContext(UNSAFE_DataRouterContext);
  return router ? <DraftDecision {...props} /> : null;
}

function DraftDecision({ count, locale, field }: GuardProps) {
  const dirty = count > 0;
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // A save already in flight can finish while the question is open.
  useEffect(() => {
    if (!dirty && blocker.state === 'blocked') blocker.proceed();
  }, [blocker, dirty]);

  return (
    <ActionDialog
      className="rv-leave-dialog"
      open={dirty && blocker.state === 'blocked'}
      title={
        <span className="rv-leave-title">
          {translate(locale, 'modules.common.unsavedChanges', { n: count })}
        </span>
      }
      cancelLabel={formatRecordMessage(locale, 'unsavedNavigationStay')}
      confirmLabel={formatRecordMessage(locale, 'unsavedNavigationConfirm')}
      danger
      onCancel={() => {
        if (blocker.state !== 'blocked') return;
        blocker.reset();
        field.current?.focus();
      }}
      onConfirm={() => blocker.proceed?.()}
    />
  );
}
