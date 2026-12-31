/**
 * Customer 360 (CW-P37): one team on one page from `press_tr.api.ops.customer_overview`.
 * Five sections: team, sites, subscription and modules, collection, support records.
 * The view only reads. Collection, credit and refund buttons come with the collection work.
 */
import { Alert } from 'antd';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useMessage, type MessageKey } from '@/app/locale';

import { useRead } from '../data';
import { DateValue, ResourceView, Section } from '../shared';
import type { CollectionStage, CustomerOverview, OperatorClient } from './model';
import { Field } from './Field';
import { SitesSection } from './SitesSection';
import { valueText } from './values';

const STAGE_KEYS: Record<CollectionStage, MessageKey> = {
  clear: 'operator.collection.stage.clear',
  open: 'operator.collection.stage.open',
  overdue: 'operator.collection.stage.overdue',
  suspended: 'operator.collection.stage.suspended',
  uncollectible: 'operator.collection.stage.uncollectible',
};

function TeamSection({ data }: { data: CustomerOverview }) {
  const m = useMessage();
  const { team } = data;
  return (
    <Section title={m('operator.team.title')}>
      <dl className="operator-details">
        <Field label={m('operator.team.company')}>{team.title}</Field>
        <Field label={m('operator.team.name')}>{team.name}</Field>
        <Field label={m('operator.team.status')}>
          {team.enabled ? m('operator.team.enabled') : m('operator.team.disabled')}
        </Field>
        <Field label={m('operator.team.country')}>{team.country}</Field>
        <Field label={m('operator.team.currency')}>{team.currency}</Field>
      </dl>
    </Section>
  );
}

function SubscriptionSection({ data }: { data: CustomerOverview }) {
  const m = useMessage();
  return (
    <Section title={m('operator.subscriptions.title')}>
      <dl className="operator-details">
        <Field label={m('operator.subscriptions.paidPlan')}>
          {data.paidPlan?.plan ?? m('operator.subscriptions.noPaidPlan')}
        </Field>
        {data.paidPlan && (
          <Field label={m('operator.subscriptions.paidUntil')}>
            <DateValue value={data.paidPlan.periodEnd} />
          </Field>
        )}
      </dl>
      {data.subscriptions.length === 0 ? (
        <p>{m('operator.subscriptions.empty')}</p>
      ) : (
        <ul className="operator-records" aria-label={m('operator.subscriptions.list')}>
          {data.subscriptions.map((s) => (
            <li key={s.name}>
              <dl className="operator-details">
                <Field label={m('operator.subscriptions.record')}>{s.name}</Field>
                <Field label={m('operator.subscriptions.type')}>
                  {valueText(m, 'documentType', s.documentType)}
                </Field>
                <Field label={m('operator.subscriptions.subject')}>{s.documentName}</Field>
                <Field label={m('operator.sites.site')}>{s.site}</Field>
                <Field label={m('operator.sites.plan')}>{s.plan}</Field>
                <Field label={m('operator.subscriptions.interval')}>
                  {valueText(m, 'interval', s.interval)}
                </Field>
              </dl>
            </li>
          ))}
        </ul>
      )}
      {data.hasMoreSubscriptions && <p>{m('operator.subscriptions.more')}</p>}
    </Section>
  );
}

function CollectionSection({ data }: { data: CustomerOverview }) {
  const m = useMessage();
  return (
    <Section title={m('operator.collection.title')}>
      <dl className="operator-details">
        <Field label={m('operator.collection.stage')}>{m(STAGE_KEYS[data.collectionStage])}</Field>
      </dl>
      <p className="operator-muted">{m('operator.collection.note')}</p>
    </Section>
  );
}

function SupportSection({ data }: { data: CustomerOverview }) {
  const m = useMessage();
  return (
    <Section title={m('operator.support.title')}>
      {data.supportRecords.length === 0 ? (
        <p>{m('operator.support.empty')}</p>
      ) : (
        <ul className="operator-records" aria-label={m('operator.support.list')}>
          {data.supportRecords.map((r) => (
            <li key={r.name}>
              <dl className="operator-details">
                <Field label={m('operator.support.record')}>{r.name}</Field>
                <Field label={m('operator.support.status')}>
                  {valueText(m, 'support', r.status)}
                </Field>
                <Field label={m('operator.support.administrator')}>
                  {r.administrator ? m('operator.support.yes') : m('operator.support.no')}
                </Field>
                <Field label={m('operator.support.requested')}>
                  <DateValue value={r.requestedAt} />
                </Field>
                <Field label={m('operator.support.approved')}>
                  <DateValue value={r.approvedAt} />
                </Field>
                <Field label={m('operator.support.expires')}>
                  <DateValue value={r.expiresAt} />
                </Field>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function CustomerView({ client, team }: { client: OperatorClient; team: string }) {
  const m = useMessage();
  const [params] = useSearchParams();
  const back = new URLSearchParams(params);
  back.delete('customer');
  const load = useCallback(
    (signal: AbortSignal) => client.customerOverview(team, { signal }),
    [client, team],
  );
  const read = useRead(load, `operator-customer:${team}`);
  // AI contract: start each team's overview above the fold, even after a long search.
  const backLink = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    if (read.state.status === 'loading') return;
    backLink.current?.closest('section')?.scrollIntoView?.({ block: 'start' });
  }, [team, read.state.status]);
  // AI contract: opening a team moves the focus to the page title, without scrolling past it.
  useEffect(() => {
    const title = backLink.current?.closest('.module-page')?.querySelector<HTMLElement>('h1');
    if (!title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, [team]);
  return (
    <>
      <p>
        <Link ref={backLink} to={`?${back.toString()}`}>
          {m('operator.customer.back')}
        </Link>
      </p>
      {read.state.status === 'error' && read.state.error === 'notFound' ? (
        <Alert role="alert" type="warning" message={m('operator.customer.notFound')} />
      ) : (
        <ResourceView state={read.state} retry={read.refresh}>
          {(data) => (
            <>
              <TeamSection data={data} />
              <SitesSection data={data} />
              <SubscriptionSection data={data} />
              <CollectionSection data={data} />
              <SupportSection data={data} />
            </>
          )}
        </ResourceView>
      )}
    </>
  );
}
