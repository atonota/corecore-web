import { Button, Checkbox, Input } from 'antd';
import { useCallback, useId } from 'react';
import { useMessage } from '@/app/locale';
import { useModule } from '../context';
import { object } from '../contracts';
import { useMutation, useRead } from '../data';
import { ResourceView, Section } from '../shared';

function consentState(value: unknown) {
  const data = object(value);
  if (data.guardian_consent_required === false || data.status === 'approved') return 'clear';
  if (data.status === 'pending') return 'pending';
  if (data.guardian_consent_required === true) return 'required';
  throw new Error('invalid_response');
}

export function GuardianConsent() {
  const get = useModule()?.client?.getGuardianConsent;
  const load = useCallback(
    async (signal: AbortSignal) => consentState(await get?.({ signal })),
    [get],
  );
  const { state, refresh } = useRead(get ? load : null, 'guardian-consent');
  if (!get) return null;
  return (
    <ResourceView state={state} retry={refresh}>
      {(status) =>
        status === 'clear' ? null : <ConsentStep pending={status === 'pending'} refresh={refresh} />
      }
    </ResourceView>
  );
}

function ConsentStep({ pending, refresh }: { pending: boolean; refresh: () => void }) {
  const env = useModule();
  const m = useMessage();
  const send = env?.client?.requestGuardianConsent;
  const { state, run } = useMutation();
  const reason = useId();
  const emailId = useId();
  const waiting = pending || state.status === 'success';
  return (
    <Section title={m('modules.guardian.title')}>
      {waiting ? (
        <p role="status">{m('modules.guardian.pending')}</p>
      ) : state.status === 'error' ? (
        <p role="alert">{m('modules.guardian.error')}</p>
      ) : (
        <form
          className="module-stack module-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!send) return;
            const email = String(new FormData(event.currentTarget).get('email')).trim();
            void run(async (signal) => {
              const status = consentState(await send(email, { signal }));
              if (status !== 'pending') throw new Error('invalid_response');
            });
          }}
        >
          <label htmlFor={emailId}>{m('modules.guardian.email')}</label>
          <Input
            id={emailId}
            type="email"
            name="email"
            required
            autoComplete="off"
            maxLength={254}
            disabled={state.status === 'pending'}
          />
          <div className="module-actions">
            <Button
              type="primary"
              htmlType="submit"
              loading={state.status === 'pending'}
              disabled={!send}
            >
              {m('modules.guardian.send')}
            </Button>
          </div>
        </form>
      )}
      {(waiting || state.status === 'error') && (
        <div className="module-actions">
          <Button onClick={refresh}>{m('modules.guardian.refresh')}</Button>
        </div>
      )}
      <p id={reason}>{m('modules.guardian.reason')}</p>
      <div className="module-actions guardian-options">
        {[m('modules.guardian.measurement'), m('modules.guardian.personalization')].map((label) => (
          <Checkbox key={label} checked={false} disabled aria-describedby={reason}>
            {label}
          </Checkbox>
        ))}
      </div>
    </Section>
  );
}
