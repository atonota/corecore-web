/**
 * Sites of one team (CW-P37). On a wide screen the sites are a table in its own scroll box.
 * On a phone they are a list. A tap on a row opens all fields in the shared bottom sheet.
 */
import { useRef, useState, useSyncExternalStore } from 'react';

import { useMessage } from '@/app/locale';
import { BottomSheet, Button } from '@/components/controls';

import { DateValue, Section } from '../shared';
import { Field } from './Field';
import type { CustomerOverview, OperatorSite } from './model';
import { valueText } from './values';

/** The inverse of the phone shell query (`src/shell/layout/useMedia.ts`). */
const WIDE_QUERY = '(min-width: 768px) and (min-height: 500px)';

function useWide(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(WIDE_QUERY);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}

type Opener = (site: OperatorSite, trigger: HTMLElement) => void;

function modulesText(site: OperatorSite): string | null {
  return site.modules.length > 0 ? site.modules.join(', ') : null;
}

function SiteDetails({ site }: { site: OperatorSite }) {
  const m = useMessage();
  return (
    <dl className="operator-details">
      <Field label={m('operator.sites.status')}>{valueText(m, 'site', site.status)}</Field>
      <Field label={m('operator.sites.plan')}>{site.plan}</Field>
      <Field label={m('operator.sites.trialEnd')}>
        <DateValue value={site.trialEnd} />
      </Field>
      <Field label={m('operator.sites.modules')}>{modulesText(site)}</Field>
    </dl>
  );
}

function SiteList({ sites, open }: { sites: OperatorSite[]; open: Opener }) {
  const m = useMessage();
  return (
    <ul className="operator-site-list" aria-label={m('operator.sites.title')}>
      {sites.map((site) => (
        <li key={site.name}>
          <button
            type="button"
            className="operator-site-row"
            onClick={(event) => open(site, event.currentTarget)}
          >
            <span className="operator-hit-title">{site.name}</span>
            <span className="operator-muted">{valueText(m, 'site', site.status)}</span>
            <span className="operator-muted">{site.plan ?? m('operator.notGiven')}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function SiteTable({ sites, open }: { sites: OperatorSite[]; open: Opener }) {
  const m = useMessage();
  return (
    <div
      className="operator-table-scroll"
      data-scroll-x
      tabIndex={0}
      role="region"
      aria-label={m('operator.sites.scroll')}
    >
      <table className="operator-table">
        <caption className="atonota-visually-hidden">{m('operator.sites.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{m('operator.sites.site')}</th>
            <th scope="col">{m('operator.sites.status')}</th>
            <th scope="col">{m('operator.sites.plan')}</th>
            <th scope="col">{m('operator.sites.trialEnd')}</th>
            <th scope="col">{m('operator.sites.modules')}</th>
            <th scope="col">
              <span className="atonota-visually-hidden">{m('operator.sites.open')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sites.map((site) => (
            <tr key={site.name}>
              <th scope="row">{site.name}</th>
              <td>{valueText(m, 'site', site.status)}</td>
              <td>{site.plan ?? m('operator.notGiven')}</td>
              <td>
                <DateValue value={site.trialEnd} />
              </td>
              <td>{modulesText(site) ?? m('operator.notGiven')}</td>
              <td>
                <Button
                  aria-label={m('operator.sites.openNamed', { name: site.name })}
                  onClick={(event) => open(site, event.currentTarget)}
                >
                  {m('operator.sites.open')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SitesSection({ data }: { data: CustomerOverview }) {
  const m = useMessage();
  const wide = useWide();
  const [shown, setShown] = useState<OperatorSite | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const open: Opener = (site, element) => {
    trigger.current = element;
    setShown(site);
  };
  return (
    <Section title={m('operator.sites.title')}>
      {data.sites.length === 0 ? (
        <p>{m('operator.sites.empty')}</p>
      ) : wide ? (
        <SiteTable sites={data.sites} open={open} />
      ) : (
        <SiteList sites={data.sites} open={open} />
      )}
      {data.hasMoreSites && <p>{m('operator.sites.more')}</p>}
      <BottomSheet
        open={shown !== null}
        title={shown ? m('operator.sites.sheetTitle', { name: shown.name }) : ''}
        onClose={() => setShown(null)}
        returnFocus={trigger}
      >
        {shown && <SiteDetails site={shown} />}
      </BottomSheet>
    </Section>
  );
}
