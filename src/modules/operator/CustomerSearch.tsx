/**
 * Customer search (CW-P37): `press_tr.api.ops.search_customers`. Each hit shows the team name,
 * the company name and the number of sites. A hit opens the Customer 360 view.
 * The search text and page live in the address, so the back button returns to the same results.
 */
import type { InputRef } from 'antd';
import { useCallback, useEffect, useId, useRef, useState, type MutableRefObject } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useMessage } from '@/app/locale';
import { Button, PlainInput as Input } from '@/components/controls';

import { useRead } from '../data';
import { Pager, ResourceView, Section } from '../shared';
import { SEARCH_PAGE_SIZE, type OperatorClient } from './model';

/** Press needs at least two letters or digits. The percent sign and backslash do not count. */
function searchable(query: string): boolean {
  return query.length <= 140 && /[\p{L}\p{N}].*[\p{L}\p{N}]/su.test(query);
}

const QUERY_KEY = 'q';
const START_KEY = 'start';

type ReturnTo = MutableRefObject<string | null>;

function Results({
  client,
  query,
  start,
  focusSearch,
  returnTo,
}: {
  client: OperatorClient;
  query: string;
  start: number;
  focusSearch: () => void;
  returnTo: ReturnTo;
}) {
  const m = useMessage();
  const [params, setParams] = useSearchParams();
  const load = useCallback(
    (signal: AbortSignal) => client.searchCustomers({ query, start }, { signal }),
    [client, query, start],
  );
  const read = useRead(load, `operator-search:${query}:${start}`);
  // Matching link refs consume the team before this effect runs.
  useEffect(() => {
    if (read.state.status !== 'loading') focusSearch();
  }, [read.state.status, focusSearch]);
  const open = (team: string) => {
    const next = new URLSearchParams(params);
    next.set('customer', team);
    return `?${next.toString()}`;
  };
  const focusReturned = (team: string) => (link: HTMLAnchorElement | null) => {
    if (!link || returnTo.current !== team) return;
    returnTo.current = null;
    link.focus();
  };
  return (
    <ResourceView state={read.state} retry={read.refresh}>
      {(page) =>
        page.customers.length === 0 ? (
          <p>{m('operator.search.empty')}</p>
        ) : (
          <>
            <ul className="operator-hits" aria-label={m('operator.search.results')}>
              {page.customers.map((hit) => (
                <li key={hit.team}>
                  <Link ref={focusReturned(hit.team)} className="operator-hit" to={open(hit.team)}>
                    <span className="operator-hit-title">{hit.title ?? hit.team}</span>
                    <span className="operator-muted">{hit.team}</span>
                    <span>{m('operator.search.siteCount', { count: hit.siteCount })}</span>
                    {!hit.enabled && (
                      <span className="operator-muted">{m('operator.team.disabled')}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
            <Pager
              label={m('operator.search.pages')}
              start={start}
              hasNext={page.hasNextPage && start + SEARCH_PAGE_SIZE <= 10000}
              change={(next) => {
                const p = new URLSearchParams(params);
                p.set(START_KEY, String(Math.max(0, next - (next % SEARCH_PAGE_SIZE))));
                setParams(p);
              }}
            />
          </>
        )
      }
    </ResourceView>
  );
}

export function CustomerSearch({
  client,
  returnTo: returnToRef,
}: {
  client: OperatorClient;
  returnTo: ReturnTo;
}) {
  const m = useMessage();
  const id = useId();
  const [params, setParams] = useSearchParams();
  const query = params.get(QUERY_KEY) ?? '';
  // AI contract: validate the URL before calling Press, including on direct navigation.
  const start = Number(params.get(START_KEY));
  const validPage = Number.isInteger(start) && start >= 0 && start <= 10000;
  const [draft, setDraft] = useState(query);
  // The browser back button changes the address. The box then shows the search of the address.
  const [shown, setShown] = useState(query);
  if (shown !== query) {
    setShown(query);
    setDraft(query);
  }
  // AI contract: consume an unmatched return once, before a later search can steal focus.
  const input = useRef<InputRef>(null);
  const focusSearch = useCallback(() => {
    if (!returnToRef.current) return;
    returnToRef.current = null;
    input.current?.focus();
  }, [returnToRef]);
  const showResults = validPage && searchable(query);
  useEffect(() => {
    if (!showResults) focusSearch();
  }, [showResults, focusSearch]);
  const ready = searchable(draft.trim());
  return (
    <Section title={m('operator.search.title')}>
      <form
        role="search"
        className="module-stack module-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          setParams({ [QUERY_KEY]: draft.trim() });
        }}
      >
        <label htmlFor={`${id}-q`}>{m('operator.search.label')}</label>
        <Input
          ref={input}
          id={`${id}-q`}
          type="search"
          maxLength={140}
          aria-describedby={`${id}-hint`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <p id={`${id}-hint`} className="operator-muted">
          {m('operator.search.hint')}
        </p>
        <div className="module-actions">
          <Button htmlType="submit" type="primary" disabled={!ready}>
            {m('operator.search.action')}
          </Button>
        </div>
      </form>
      {showResults && (
        <Results
          client={client}
          query={query}
          start={start}
          returnTo={returnToRef}
          focusSearch={focusSearch}
        />
      )}
    </Section>
  );
}
