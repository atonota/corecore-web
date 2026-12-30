import { Alert, Button } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ActionOutcome, IdempotentRunner } from '@/api';

import { failureKind } from './data';
import { useMessage } from '@/app/locale';

/**
 * The button and the outcome of an action with a lasting effect.
 * Contract: `contracts/idempotency.md` in the `atonota/corecore` repository (AJA-1749, AJA-1754).
 *
 * - Two presses send one request. The button says "Processing" while a request is in flight.
 * - After a lost response the action is retried with the same idempotency key.
 * - On a version conflict the user sees the warning. The form values are not cleared.
 */
export function IdempotentAction<T>({
  name,
  label,
  runner,
  send,
  onDone,
  disabled = false,
  quietDone = false,
}: {
  /** The storage name. `idempotencyKeyName(team, action, form)` builds it. */
  name: string;
  label: string;
  runner: IdempotentRunner;
  send: (key: string) => Promise<T>;
  onDone?: (value: T) => void;
  /** The button stays closed, for example until a required box is ticked. */
  disabled?: boolean;
  /** The caller writes its own result text, so the generic "done" notice is not shown. */
  quietDone?: boolean;
}) {
  const m = useMessage();
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<ActionOutcome<T> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const press = useCallback(() => {
    if (pending || disabled) return;
    setPending(true);
    setOutcome(null);
    const settle = (result: ActionOutcome<T>) => {
      if (!mounted.current) return;
      setPending(false);
      setOutcome(result);
    };
    // An unexpected rejection also ends the waiting state. It is unknown whether the request went out.
    void runner.run(name, send).then(
      (result) => {
        settle(result);
        if (mounted.current && result.status === 'done') onDone?.(result.value);
      },
      (error: unknown) => settle({ status: 'uncertain', error }),
    );
  }, [disabled, name, onDone, pending, runner, send]);

  return (
    <div className="module-stack">
      <Button
        type="primary"
        onClick={press}
        // A running action keeps its focus and its outcome. `press` ignores it meanwhile.
        disabled={disabled && !pending}
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
      >
        {pending ? m('modules.common.processing') : label}
      </Button>
      <div aria-live="polite">
        {outcome && !(quietDone && outcome.status === 'done') && (
          <OutcomeNotice outcome={outcome} />
        )}
      </div>
    </div>
  );
}

function OutcomeNotice<T>({ outcome }: { outcome: ActionOutcome<T> }) {
  const m = useMessage();
  switch (outcome.status) {
    case 'done':
      return <Alert type="success" message={m('modules.common.actionDone')} />;
    case 'conflict':
      return (
        <Alert
          type="warning"
          message={m('modules.common.versionConflict')}
          description={m('modules.common.versionConflictHint')}
        />
      );
    case 'reused':
      return <Alert type="warning" message={m('modules.common.keyReused')} />;
    case 'stale':
      return <Alert type="info" message={m('modules.common.staleKey')} />;
    case 'unstored':
      return <Alert type="warning" message={m('modules.common.keyNotStored')} />;
    case 'uncertain':
      return <Alert type="warning" message={m('modules.common.actionUncertain')} />;
    case 'failed':
      return (
        <Alert type="error" message={m(`modules.common.${failureKind(outcome.error, true)}`)} />
      );
  }
}
