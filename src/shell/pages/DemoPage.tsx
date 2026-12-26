import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useMessage, type MessageKey } from '@/app/locale';

import { PageHeader } from '../header/PageHeader';
import { routes } from '../paths';
import type { ViewType } from '../tokens';

const noop = () => undefined;

/**
 * Sample data for the long filter row (AJA-1746). Used when the page opens with `?filters=long`.
 * These labels are not real records. The text comes from the catalogue.
 */
const DEMO_LONG_FILTERS: readonly { key: string; labelKey: MessageKey }[] = [
  { key: 'region', labelKey: 'shell.demo.filter.region' },
  { key: 'owner', labelKey: 'shell.demo.filter.owner' },
  { key: 'status', labelKey: 'shell.demo.filter.status' },
  { key: 'period', labelKey: 'shell.demo.filter.period' },
  { key: 'code', labelKey: 'shell.demo.filter.code' },
];

/**
 * The shell's test page. Opens at `/_demo/shell` only in the e2e build.
 * Here the menu is rendered with sample groups. The page has a breadcrumb link and a text link.
 * Browser tests check focus, underline and touch area on these elements.
 * With `?filters=long` the header shows five long active filters.
 */
export default function DemoPage() {
  const m = useMessage();
  const [params] = useSearchParams();
  const longFilters = params.get('filters') === 'long';
  const [filters, setFilters] = useState(longFilters ? [...DEMO_LONG_FILTERS] : []);
  const [search, setSearch] = useState(longFilters ? 'AB-120' : '');
  const [view, setView] = useState<ViewType>('report');

  return (
    <div className="shell-page">
      <PageHeader
        title={m('shell.demo.title')}
        crumbs={[
          { label: m('shell.pages.home'), to: routes.home() },
          { label: m('shell.demo.title') },
        ]}
        view={view}
        onViewChange={longFilters ? setView : noop}
        state={{ kind: 'normal', syncedAt: '10:42' }}
        {...(longFilters
          ? {
              search,
              onSearchChange: setSearch,
              filters: filters.map((f) => ({ key: f.key, label: m(f.labelKey) })),
              onRemoveFilter: (key: string) => setFilters((f) => f.filter((x) => x.key !== key)),
              onClearFilters: () => setFilters([]),
            }
          : {})}
      />
      <div className="shell-body">
        <p className="shell-muted">{m('shell.pages.sample')}</p>
        <p>
          {m('shell.demo.linkBefore')} <Link to={routes.assistant()}>{m('shell.demo.link')}</Link>{' '}
          {m('shell.demo.linkAfter')}
        </p>
      </div>
    </div>
  );
}
