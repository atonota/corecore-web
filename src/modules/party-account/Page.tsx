// Party account (CW-P59): pick a customer or supplier, then read its invoices and payments.
// The outstanding amount comes from the server. The panel never computes a balance.
import { Alert } from 'antd';
import { useId, useMemo, useState } from 'react';

import { useFormat, useMessage, type MessageKey } from '@/app/locale';
import { Select } from '@/components/controls';

import { useModule } from '../context';
import { useRead } from '../data';
import { ModuleFrame, ResourceView, Section } from '../shared';
import { readPartyAccount, searchParties } from './client';

type PartyType = 'Customer' | 'Supplier';
type Account = Awaited<ReturnType<typeof readPartyAccount>>;

/** AI contract: one movement row; every value is already a display string. */
function Row({ id, cells }: { id: string; cells: [MessageKey, string, string?][] }) {
  const m = useMessage();
  return (
    <li className="module-record">
      <h3>{id}</h3>
      <dl>
        {cells.map(([label, value, testId]) => (
          <div key={label}>
            <dt>{m(label)}</dt>
            <dd data-testid={testId}>{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

/** AI contract: draws the server rows as they are; no sums and no derived remainder. */
function Movements({ account }: { account: Account }) {
  const m = useMessage();
  const f = useFormat();
  const money = (value: number | string, code: string) => f.money(Number(value), code);
  if (account.invoices.length === 0 && account.payments.length === 0)
    return <p role="status">{m('modules.partyAccount.empty')}</p>;
  return (
    <>
      <Section title={m('modules.partyAccount.invoices')}>
        <ul className="module-records">
          {account.invoices.map((row) => (
            <Row
              key={row.name}
              id={row.name}
              cells={[
                ['modules.partyAccount.date', f.date(row.posting_date)],
                ['modules.partyAccount.total', money(row.grand_total, row.currency)],
                [
                  'modules.partyAccount.outstanding',
                  money(row.outstanding_amount, row.currency),
                  `outstanding-${row.name}`,
                ],
              ]}
            />
          ))}
        </ul>
      </Section>
      <Section title={m('modules.partyAccount.payments')}>
        <ul className="module-records">
          {account.payments.map((row) => (
            <Row
              key={row.name}
              id={row.name}
              cells={[
                ['modules.partyAccount.date', f.date(row.posting_date)],
                [
                  'modules.partyAccount.paid',
                  money(row.paid_amount, row.paid_from_account_currency),
                ],
              ]}
            />
          ))}
        </ul>
      </Section>
    </>
  );
}

export default function PartyAccountPage() {
  const m = useMessage();
  const id = useId();
  const api = useModule()?.client?.records;
  const [type, setType] = useState<PartyType>('Customer');
  const [search, setSearch] = useState('');
  const [party, setParty] = useState<string>();
  const loadParties = useMemo(
    () => api && ((signal: AbortSignal) => searchParties(api, type, search, signal)),
    [api, type, search],
  );
  const parties = useRead(loadParties ?? null, `parties:${type}:${search}`, true);
  const loadAccount = useMemo(
    () =>
      api && party ? (signal: AbortSignal) => readPartyAccount(api, type, party, signal) : null,
    [api, type, party],
  );
  const account = useRead(loadAccount, `account:${type}:${party}`);
  const names = parties.state.status === 'ready' ? parties.state.data : [];
  return (
    <ModuleFrame title={m('modules.partyAccount.title')}>
      <div className="module-stack module-form">
        <label htmlFor={`${id}-type`}>{m('modules.partyAccount.type')}</label>
        <Select<PartyType>
          id={`${id}-type`}
          value={type}
          onChange={(value) => {
            setType(value);
            setParty(undefined);
            setSearch('');
          }}
          options={[
            { value: 'Customer', label: m('modules.partyAccount.customer') },
            { value: 'Supplier', label: m('modules.partyAccount.supplier') },
          ]}
        />
        <label htmlFor={`${id}-party`}>{m('modules.partyAccount.party')}</label>
        <Select<string>
          id={`${id}-party`}
          showSearch
          filterOption={false}
          value={party ?? null}
          loading={parties.state.status === 'loading'}
          onSearch={setSearch}
          onChange={setParty}
          options={names.map((name) => ({ value: name, label: name }))}
        />
        {parties.state.status === 'error' && (
          <Alert role="alert" type="error" message={m(`modules.common.${parties.state.error}`)} />
        )}
      </div>
      {party ? (
        <ResourceView state={account.state} retry={account.refresh}>
          {(data) => <Movements account={data} />}
        </ResourceView>
      ) : (
        <p>{m('modules.partyAccount.choose')}</p>
      )}
    </ModuleFrame>
  );
}
