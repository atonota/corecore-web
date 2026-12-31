// The "Customers" page (G-169, G-170). Shows the reseller's linked customers and site statuses.
// "Reseller Admin" sends a new customer request. "Reseller Assistant" only reads the page.
// The menu and page gate do not open this page to a tenant account. The server still checks.
import { Alert, Button } from 'antd';
import { EMAIL_TYPING, isValidEmail, normalizeEmailInput } from '@/app/locale/email';
import { PlainInput as Input } from '@/components/controls';
import { useCallback, useId, useState } from 'react';

import type { CustomerStatus, ResellerCustomer } from '../../api';
import { canRequestCustomer, isReadOnly, useRoles } from '../access';
import { useModule } from '../context';
import { useMutation, useRead } from '../data';
import { useMessage, type MessageKey } from '@/app/locale';

type Translate = ReturnType<typeof useMessage>;
import type { ResellerClient } from '../runtime';
import { ModuleFrame, ResourceView, Section } from '../shared';

interface CustomerRow extends ResellerCustomer {
  /** `null` if the status cannot be read. The row is still shown. */
  status: CustomerStatus['status'] | null;
}

/** At most this many status requests run at once. This respects the server's rate limit. */
const STATUS_BATCH = 5;

async function loadRows(client: ResellerClient, signal: AbortSignal): Promise<CustomerRow[]> {
  const customers = await client.listCustomers({ signal });
  const rows: CustomerRow[] = [];
  for (let i = 0; i < customers.length; i += STATUS_BATCH) {
    const batch = customers.slice(i, i + STATUS_BATCH);
    const statuses = await Promise.allSettled(
      batch.map((c) => client.customerStatus(c.customer_tenant, { signal })),
    );
    batch.forEach((c, index) => {
      const result = statuses[index];
      rows.push({ ...c, status: result?.status === 'fulfilled' ? result.value.status : null });
    });
  }
  return rows;
}

const SITE_STATUS: Readonly<Record<string, MessageKey>> = {
  active: 'modules.site.status.active',
  pending: 'modules.site.status.pending',
  suspended: 'modules.site.status.suspended',
  archived: 'modules.site.status.archived',
};

/** A known status is translated. An unknown status is shown as the server wrote it. */
function statusLabel(m: Translate, status: string | null): string {
  if (status === null) return m('modules.common.statusUnknown');
  return Object.hasOwn(SITE_STATUS, status) ? m(SITE_STATUS[status] as MessageKey) : status;
}

function RequestForm({ client }: { client: ResellerClient }) {
  const m = useMessage();
  const id = useId();
  const action = useMutation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  // Own Unicode check instead of the browser `type="email"` check (CW-P18-C).
  const [badEmail, setBadEmail] = useState(false);
  const [sent, setSent] = useState<string>();
  if (sent) {
    return (
      <Alert type="success" role="status" message={m('modules.common.requestSent', { id: sent })} />
    );
  }
  const ready = name.trim().length > 0 && email.trim().length > 0;
  return (
    <form
      className="module-stack module-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        const cleanEmail = normalizeEmailInput(email);
        const valid = isValidEmail(cleanEmail);
        setBadEmail(!valid);
        if (!valid) return;
        void action
          .run((signal) =>
            client.requestCustomer(
              { customer_name: name.trim(), contact_email: cleanEmail },
              { signal },
            ),
          )
          .then((result) => result && setSent(result.name));
      }}
    >
      <p>{m('modules.common.requestNote')}</p>
      <label htmlFor={`${id}-name`}>{m('modules.common.customerName')}</label>
      <Input
        id={`${id}-name`}
        required
        maxLength={140}
        autoComplete="organization"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <label htmlFor={`${id}-email`}>{m('modules.common.contactEmail')}</label>
      <Input
        id={`${id}-email`}
        required
        maxLength={140}
        autoComplete="email"
        inputMode="email"
        {...EMAIL_TYPING}
        status={badEmail ? 'error' : ''}
        aria-invalid={badEmail || undefined}
        aria-describedby={badEmail ? `${id}-email-error` : undefined}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          // A corrected address clears the error at once.
          if (badEmail) setBadEmail(!isValidEmail(event.target.value));
        }}
      />
      {badEmail && (
        <p id={`${id}-email-error`} role="alert">
          {m('modules.users.emailInvalid')}
        </p>
      )}
      {action.state.status === 'error' && (
        <Alert role="alert" type="error" message={m(`modules.common.${action.state.error}`)} />
      )}
      <Button
        htmlType="submit"
        type="primary"
        disabled={!ready}
        loading={action.state.status === 'pending'}
      >
        {m('modules.common.sendRequest')}
      </Button>
    </form>
  );
}

export default function CustomersPage() {
  const env = useModule();
  const m = useMessage();
  const roles = useRoles();
  const [client, setClient] = useState<ResellerClient>();
  const [requesting, setRequesting] = useState(false);
  const loadClient = env?.client?.resellers;
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!loadClient) throw new Error('unavailable');
      const reseller = await loadClient();
      setClient(reseller);
      return loadRows(reseller, signal);
    },
    [loadClient],
  );
  const read = useRead(loadClient ? load : null, 'customers');
  const readOnly = isReadOnly(roles);
  const canRequest = canRequestCustomer(roles) && !readOnly;
  return (
    <ModuleFrame title={m('modules.common.customers')}>
      {readOnly && <Alert type="info" message={m('modules.common.readOnlySection')} />}
      {canRequest && client && (
        <Section title={m('modules.common.newCustomerRequest')}>
          {requesting ? (
            <RequestForm client={client} />
          ) : (
            <div className="module-actions">
              <Button type="primary" onClick={() => setRequesting(true)}>
                {m('modules.common.newCustomerRequest')}
              </Button>
            </div>
          )}
        </Section>
      )}
      <Section title={m('modules.common.customerList')}>
        <ResourceView state={read.state} retry={read.refresh}>
          {(rows) =>
            rows.length === 0 ? (
              <p>{m('modules.common.noCustomers')}</p>
            ) : (
              <ul className="module-records">
                {rows.map((row) => (
                  <li key={row.customer_tenant}>
                    <dl>
                      <dt>{m('modules.common.customerTenant')}</dt>
                      <dd>{row.customer_tenant}</dd>
                      <dt>{m('modules.common.siteStatus')}</dt>
                      <dd>{statusLabel(m, row.status)}</dd>
                    </dl>
                  </li>
                ))}
              </ul>
            )
          }
        </ResourceView>
      </Section>
    </ModuleFrame>
  );
}
