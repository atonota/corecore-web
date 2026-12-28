import {
  ArrowClockwise,
  CaretLeft,
  CaretRight,
  CheckCircle,
  DotsThree,
  Export,
  Funnel,
  MagnifyingGlass,
  Plus,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { Button, Dropdown, Segmented, Select } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { useFormat, useMessage } from '@/app/locale';
import { PlainInput as Input } from '@/components/controls';
import { rtlIconProps } from '@/design/icon-direction';

import type { ViewType } from '../tokens';
import { shellTokens } from '../tokens';
import { viewIcons } from './viewIcons';

export type HeaderState =
  | { kind: 'none' }
  | { kind: 'normal'; syncedAt: string }
  | { kind: 'live'; secondsAgo: number }
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string; onRetry: () => void }
  | { kind: 'selection'; count: number; onClear: () => void }
  | { kind: 'dirty'; changes: number; onDiscard: () => void; onSave: () => void };

export interface Crumb {
  label: string;
  to?: string;
}

export interface HeaderAction {
  label: string;
  onClick: () => void;
}

export interface PageHeaderProps {
  title: string;
  crumbs: Crumb[];
  count?: number;
  view: ViewType;
  onViewChange: (v: ViewType) => void;
  state: HeaderState;
  primaryAction?: HeaderAction;
  secondaryActions?: HeaderAction[];
  /** Record navigator in the form view. */
  record?: { index: number; total: number; onPrev?: () => void; onNext?: () => void };
  search?: string;
  onSearchChange?: (q: string) => void;
  filters?: { key: string; label: string }[];
  onRemoveFilter?: (key: string) => void;
  onClearFilters?: () => void;
  savedViews?: { value: string; label: string }[];
  savedView?: string;
  onSavedViewChange?: (v: string) => void;
  /** Search, filter and view-type bar. On by default. The home page does not render the bar. */
  tools?: boolean;
}

/**
 * Page header. Default variant is "with toolbar" (HD1–HD6, VT1–VT3).
 * Every page uses this component. Content is filled from data.
 */
export function PageHeader(p: PageHeaderProps) {
  const m = useMessage();
  const { state } = p;
  const format = useFormat();
  const isForm = p.view === 'form';
  const headerRef = useRef<HTMLElement>(null);
  const [stuck, setStuck] = useState(false);

  // HD6: a bottom shadow appears when content scrolls. On wide screens content
  // scrolls inside `.shell-body`, the header's sibling.
  useEffect(() => {
    const body = headerRef.current?.parentElement?.querySelector('.shell-body');
    if (!body) return undefined;
    const onScroll = () => setStuck(body.scrollTop > 0);
    onScroll();
    body.addEventListener('scroll', onScroll, { passive: true });
    return () => body.removeEventListener('scroll', onScroll);
  }, []);

  const busy = state.kind === 'loading';

  return (
    <>
      <header
        ref={headerRef}
        className="shell-hd"
        data-stuck={stuck ? 'true' : 'false'}
        data-state={state.kind}
        aria-busy={busy}
      >
        <nav aria-label={m('shell.header.crumbs')} className="shell-hd-crumbs">
          <ol>
            {p.crumbs.map((c, i) => {
              const last = i === p.crumbs.length - 1;
              return (
                <li key={`${c.label}-${i}`}>
                  {c.to && !last ? (
                    <Link to={c.to}>{c.label}</Link>
                  ) : (
                    <span {...(last ? { 'aria-current': 'page' as const } : {})}>{c.label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="shell-hd-row">
          <div className="shell-hd-main">
            <div className="shell-hd-titlerow">
              <h1 className="shell-hd-title">{p.title}</h1>
              {p.count !== undefined && !isForm && (
                <span className="shell-hd-count">
                  {busy ? (
                    <span className="shell-skel" aria-hidden="true" />
                  ) : (
                    format.number(p.count)
                  )}
                </span>
              )}
            </div>
            <StateLine state={state} />
          </div>
          <Actions {...p} />
        </div>

        {state.kind === 'error' && (
          <div className="shell-hd-err" role="alert">
            <WarningCircle aria-hidden="true" />
            <span>{state.message}</span>
            <Button icon={<ArrowClockwise aria-hidden="true" />} onClick={state.onRetry}>
              {m('shell.header.state.retry')}
            </Button>
          </div>
        )}

        {p.tools !== false && <Toolbar {...p} />}
      </header>
    </>
  );
}

function StateLine({ state }: { state: HeaderState }) {
  const m = useMessage();
  // Without a status line, an empty "no records" text is not written. The page explains its state in the body itself.
  if (state.kind === 'none') return null;
  let body: React.ReactNode;
  switch (state.kind) {
    case 'normal':
      body = (
        <>
          <CheckCircle aria-hidden="true" />
          <span className="shell-vh">{m('shell.header.state.normal', { at: state.syncedAt })}</span>
          <span aria-hidden="true">
            {m('shell.header.state.normalShort')} · {state.syncedAt}
          </span>
        </>
      );
      break;
    case 'live':
      body = (
        <>
          <span className="shell-pulse" aria-hidden="true" />
          <span>{m('shell.header.state.live', { s: state.secondsAgo })}</span>
        </>
      );
      break;
    case 'loading':
      body = (
        <>
          <ArrowClockwise className="shell-spin" aria-hidden="true" />
          <span>{m('shell.header.state.loading')}</span>
        </>
      );
      break;
    case 'empty':
      body = <span>{m('shell.header.state.empty')}</span>;
      break;
    case 'error':
      body = (
        <>
          <WarningCircle aria-hidden="true" />
          <span>{m('shell.header.state.error')}</span>
        </>
      );
      break;
    case 'selection':
      body = <span>{m('shell.header.state.selection', { n: state.count })}</span>;
      break;
    case 'dirty':
      body = (
        <>
          <span className="shell-dot" aria-hidden="true" />
          <span>{m('shell.header.state.dirty', { n: state.changes })}</span>
        </>
      );
      break;
  }
  return (
    <p className="shell-hd-sync" role="status" data-kind={state.kind}>
      {body}
    </p>
  );
}

function Actions(p: PageHeaderProps) {
  const m = useMessage();
  const { state } = p;

  if (state.kind === 'selection') {
    return (
      <div className="shell-hd-act" data-kind="bulk">
        <Button icon={<Export aria-hidden="true" />}>{m('shell.header.state.bulkExport')}</Button>
        <Button danger icon={<Trash aria-hidden="true" />}>
          {m('shell.header.state.bulkDelete')}
        </Button>
        <Button
          type="text"
          aria-label={m('shell.header.state.clearSelection')}
          icon={<X aria-hidden="true" />}
          onClick={state.onClear}
        />
      </div>
    );
  }

  if (state.kind === 'dirty') {
    return (
      <div className="shell-hd-act" data-kind="dirty">
        <Button onClick={state.onDiscard}>{m('shell.header.state.discard')}</Button>
        <Button type="primary" onClick={state.onSave}>
          {m('shell.header.state.save')}
        </Button>
      </div>
    );
  }

  const more = p.secondaryActions ?? [];
  return (
    <div className="shell-hd-act">
      {more.length > 0 && (
        <Dropdown
          trigger={['click']}
          menu={{
            items: more.map((a) => ({ key: a.label, label: a.label, onClick: a.onClick })),
          }}
        >
          <Button aria-label={m('shell.header.more')} icon={<DotsThree aria-hidden="true" />} />
        </Dropdown>
      )}
      {p.primaryAction && (
        <Button
          type="primary"
          icon={<Plus aria-hidden="true" />}
          onClick={p.primaryAction.onClick}
          disabled={state.kind === 'loading'}
        >
          {p.primaryAction.label}
        </Button>
      )}
    </div>
  );
}

function Toolbar(p: PageHeaderProps) {
  const m = useMessage();
  const isForm = p.view === 'form';
  const format = useFormat();
  const filters = p.filters ?? [];
  return (
    <div className="shell-hd-tools">
      {isForm ? (
        p.record && (
          <div className="shell-hd-pager">
            <Button
              aria-label={m('shell.header.prev')}
              icon={<CaretLeft aria-hidden="true" {...rtlIconProps('CaretLeft')} />}
              disabled={p.record.index <= 1}
              onClick={p.record.onPrev}
            />
            <span>
              {m('shell.header.recordPos', {
                i: format.number(p.record.index),
                n: format.number(p.record.total),
              })}
            </span>
            <Button
              aria-label={m('shell.header.next')}
              icon={<CaretRight aria-hidden="true" {...rtlIconProps('CaretRight')} />}
              disabled={p.record.index >= p.record.total}
              onClick={p.record.onNext}
            />
          </div>
        )
      ) : (
        <div className="shell-hd-find">
          {p.savedViews && p.savedViews.length > 0 && (
            <Select
              className="shell-hd-saved"
              aria-label={m('shell.header.savedViews')}
              options={p.savedViews}
              value={p.savedView ?? p.savedViews[0]?.value ?? null}
              onChange={(v: string) => p.onSavedViewChange?.(v)}
              popupMatchSelectWidth={false}
            />
          )}
          <Input
            type="search"
            className="shell-hd-search"
            aria-label={m('shell.header.search')}
            placeholder={m('shell.header.searchPlaceholder')}
            prefix={<MagnifyingGlass aria-hidden="true" />}
            value={p.search ?? ''}
            onChange={(e) => p.onSearchChange?.(e.target.value)}
          />
          <Button className="shell-hd-filter" icon={<Funnel aria-hidden="true" />}>
            {m('shell.header.filter')}
            {filters.length > 0 && <span className="shell-hd-badge">{filters.length}</span>}
          </Button>
        </div>
      )}

      <div className="shell-hd-vsw">
        <Segmented<ViewType>
          aria-label={m('shell.header.viewType')}
          value={p.view}
          onChange={p.onViewChange}
          options={shellTokens.header.viewTypes.map((v) => {
            const I = viewIcons[v.value];
            // The design source gives the order of the views. Their names come from the catalogue.
            const name = m(`collection.viewType.option.${v.value}`);
            return {
              value: v.value,
              title: name,
              label: (
                <span className="shell-vsw-i">
                  <I aria-hidden="true" />
                  <span className="shell-vh">{name}</span>
                </span>
              ),
            };
          })}
        />
      </div>

      {!isForm && filters.length > 0 && (
        // A filter that does not fit wraps onto a new line. No filter is hidden,
        // so each remove button stays in the Tab order (AJA-1746).
        <div className="shell-hd-chips" role="group" aria-label={m('shell.header.activeFilters')}>
          <ul className="shell-hd-chiplist">
            {filters.map((f) => (
              <li key={f.key} className="shell-hd-chip">
                <span className="shell-hd-chip-label">{f.label}</span>
                <button
                  type="button"
                  className="shell-hd-chip-x"
                  // A peer for the touch area engine: a neighbour's layer does not cover this button.
                  data-hit-target=""
                  aria-label={m('shell.header.removeFilter', { name: f.label })}
                  onClick={() => p.onRemoveFilter?.(f.key)}
                >
                  <X aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <Button type="link" className="shell-hd-clear" onClick={p.onClearFilters}>
            {m('shell.header.clearFilters')}
          </Button>
        </div>
      )}
    </div>
  );
}
