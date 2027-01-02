import { Funnel, SortAscending } from '@phosphor-icons/react';
import { theme } from 'antd';
import {
  CollectionButton as Button,
  CollectionInput as Input,
  CollectionSelect as Select,
} from './CollectionControls';
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useSyncExternalStore,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ErrorInfo, KeyboardEvent, ReactNode, RefObject } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useImeSearch } from '@/components/controls/useImeSearch';
import { scopedKey } from '@/api/request-order';
import type { SharedListState } from '@/shell/screen-share/channel';
import { rtlIconProps } from '@/design/icon-direction';
import { BulkActions } from './BulkActions';
import { fieldLabel, useCollectionText } from './messages';
import { CardView } from './CardView';
import { recordChanges } from './closedRecord';
import { SaveViewForm } from './SaveViewForm';
import { CollectionState } from './CollectionState';
import { TableView } from './TableView';
import {
  collectionPhoneMaxRem,
  collectionVariables,
  collectionViewOptions,
} from './collection-tokens';
import type { CollectionRowHeight } from './collection-tokens';
import { createCollectionCache } from './query-cache';
import {
  activeSavedView,
  applySavedView,
  namesOnlySavedView,
  readQuery,
  toListRequest,
  viewTypes,
  writeQuery,
} from './query';
import { listShareState } from './share';
import { toGroupSummaryRequest } from './summary';
import { useGroupSummary } from './use-group-summary';
import type {
  CollectionDefinition,
  CollectionQuery,
  CollectionSource,
  CollectionSummarySource,
  ListRequest,
  SavedView,
  ViewType,
} from './types';
import { CollectionError } from './types';
import './collection.css';

const heavyViews = {
  kanban: lazy(() => import('./views/KanbanView')),
  pivot: lazy(() => import('./views/PivotView')),
  report: lazy(() => import('./views/ReportView')),
  gantt: lazy(() => import('./views/GanttView')),
  timesheet: lazy(() => import('./views/TimesheetView')),
  calendar: lazy(() => import('./views/CalendarView')),
};
/** Message shown when a view bundle cannot load. A class component cannot use hooks, so this is separate. */
function ViewFailed() {
  const text = useCollectionText();
  return (
    <div role="alert">
      <p>{text('collection.view.failed')}</p>
      <Button
        onClick={() => {
          window.location.reload();
        }}
      >
        {text('collection.view.reload')}
      </Button>
    </div>
  );
}
class ViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* Errors are presented without raw server or bundler details. */
  }
  override render() {
    return this.state.failed ? <ViewFailed /> : this.props.children;
  }
}
// WebKit's native radio arrows can drop :focus-visible. Move focus before selecting instead.
function moveSavedFocus(event: KeyboardEvent<HTMLFieldSetElement>) {
  const { key, target } = event;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!(target instanceof HTMLInputElement) || !target.matches(':focus-visible')) return;
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return;
  const forwardKey = getComputedStyle(target).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const step = key === 'ArrowDown' || key === forwardKey ? 1 : -1;
  const items = Array.from(event.currentTarget.querySelectorAll('input'));
  const next = items[(items.indexOf(target) + step + items.length) % items.length];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.click();
}

/**
 * Returns `true` if the collection's own width is below the phone breakpoint.
 * The measure looks at the collection box, not the window. When the root font grows, the breakpoint grows too.
 * Without ResizeObserver (e.g. jsdom) the wide layout stays.
 */
function useNarrow(ref: RefObject<HTMLElement | null>) {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setNarrow(element.getBoundingClientRect().width < collectionPhoneMaxRem * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref]);
  return narrow;
}
export interface CollectionViewProps {
  definition: CollectionDefinition;
  /** Title shown instead of `definition.label`. A new title does not load the list again. */
  title?: string | undefined;
  source: CollectionSource;
  mode?: 'dark' | 'light';
  /**
   * Source of grouped counts and totals (`platform_core.api.collection.group_summary`).
   * If not given, Pivot and Report summarise only the loaded page.
   */
  summarySource?: CollectionSummarySource | undefined;
  /**
   * Turns on the views other than the table. Off by default.
   * It stays off in the main app until the typed `group_summary` client reaches `main`.
   */
  enableExperimentalCollectionViews?: boolean;
  /**
   * Returns the record's address. If given, the record name in the table links to the record.
   * The shell owns the address contract. The view does not build addresses.
   */
  recordHref?: ((name: string) => string) | undefined;
  /** The list sits beside an open record (VIEW-13). A press on a card then opens the record, not a sheet. */
  beside?: boolean | undefined;
  /**
   * Open organisation (workspace) ID. A change discards every pending request and cached page
   * of the old organisation. A late response or error of the old organisation is not shown.
   */
  workspace?: string | undefined;
  /**
   * Saved views. Example: "Pending", "This month" and "All".
   * The selected view is kept in the `saved` field of the address.
   */
  savedViews?: readonly SavedView[] | undefined;
  /**
   * State of the read that brings `savedViews`. Default is `ready`: the given views are final.
   * While it is `loading`, an address that only names a view sends no list request.
   * On `error` the list opens without the named view and says so.
   */
  savedViewsStatus?: 'loading' | 'ready' | 'error' | undefined;
  /** Returns all views after creating one under the given name. */
  onSaveView?:
    ((view: Pick<SavedView, 'label' | 'query'>) => Promise<readonly SavedView[]>) | undefined;
  /**
   * Table row height: `sm` 36, `md` 42, `lg` 48 px. Default is `md`.
   * On a touch screen (`any-pointer: coarse`) the row is at least `lg`.
   */
  rowHeight?: CollectionRowHeight | undefined;
  /**
   * Receives the list's masked screen state for a support share (CW-P41). Hidden field values are
   * removed before the call. If omitted, no share state is built.
   */
  onScreenState?: ((state: SharedListState) => void) | undefined;
}
export function CollectionView({
  definition,
  title = definition.label,
  source,
  mode = 'dark',
  summarySource,
  enableExperimentalCollectionViews = false,
  recordHref,
  beside,
  workspace = '',
  savedViews: givenSavedViews,
  savedViewsStatus = 'ready',
  onSaveView,
  rowHeight = 'md',
  onScreenState,
}: CollectionViewProps) {
  const text = useCollectionText();
  // If no saved views are given, the list offers only the "All" view.
  // If the given views have no unfiltered view, "All" is added first. The user can return to the unfiltered list.
  const allLabel = text('collection.savedView.all');
  const [allView, savedViews] = useMemo<[SavedView, readonly SavedView[]]>(() => {
    // A server view may already use this ID. Two options never share one ID.
    let id = 'tumu';
    while (givenSavedViews?.some((view) => view.id === id)) id += '-';
    const all: SavedView = { id, label: allLabel, query: {} };
    if (!givenSavedViews) return [all, [all]];
    return givenSavedViews.some((view) => Object.keys(view.query).length === 0)
      ? [all, givenSavedViews]
      : [all, [all, ...givenSavedViews]];
  }, [givenSavedViews, allLabel]);
  const rootRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(rootRef);
  // On a phone, "Filter" and "Sort" open their own areas.
  // Table rows are always list items on a phone. There is no sideways scrolling table (CW-P1).
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const filterPanelRef = useRef<HTMLDivElement>(null);
  const sortFieldsRef = useRef<HTMLDivElement>(null);
  const filterFieldsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // When the screen narrows, an area that holds focus stays open. Focus and input are not lost.
    if (!narrow) return;
    const active = document.activeElement;
    if (!active) return;
    if (filterPanelRef.current?.contains(active) || filterFieldsRef.current?.contains(active))
      setFilterOpen(true);
    if (sortFieldsRef.current?.contains(active)) setSortOpen(true);
  }, [narrow]);
  const [params, setParams] = useSearchParams();
  const requestedQuery = useMemo(
    () => readQuery(params, definition, savedViews),
    [params, definition, savedViews],
  );
  // Views the list may open: all with the experimental switch, else those the readable schema fills (CW-P190).
  const views = enableExperimentalCollectionViews ? viewTypes : (definition.views ?? ['table']);
  const viewOpen = views.includes(requestedQuery.view);
  const query = useMemo(
    () => (viewOpen ? requestedQuery : { ...requestedQuery, view: 'table' as const }),
    [requestedQuery, viewOpen],
  );
  // The address only names a view that is not known yet. The query is unknown, so nothing is requested.
  const waiting = savedViewsStatus === 'loading' && namesOnlySavedView(params);
  const savedName = params.get('saved');
  const savedViewMissing =
    savedViewsStatus !== 'loading' &&
    Boolean(savedName) &&
    ![allView, ...savedViews].some((view) => view.id === savedName);
  // A draft without a base was typed during the wait. It gets its base when the wait ends.
  const [draft, setDraft] = useState<{ search: string; base: string | null }>({
    search: query.search,
    base: query.search,
  });
  if (!waiting && draft.base === null)
    setDraft({ base: query.search, search: draft.search || query.search });
  const search = draft.base === null || draft.base === query.search ? draft.search : query.search;
  const activeView = waiting ? undefined : activeSavedView(query, savedViews);
  // Keep the active row in view on links, history changes and reflow.
  const selectedOption = useRef<HTMLLabelElement>(null);
  useLayoutEffect(() => {
    const option = selectedOption.current;
    const list = option?.parentElement;
    if (!narrow || !option || !list || savedViews.length < 2) return;
    const reveal = () => {
      // A wrapped label can be taller than the usual two rows when text is enlarged.
      list.style.setProperty('--collection-option-height', option.offsetHeight + 'px');
      const top = option.offsetTop;
      const bottom = top + option.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight)
        list.scrollTop = bottom - list.clientHeight;
      // Scroll the whole group above the fixed phone bar without clipping a tall option.
      if (option.querySelector('html[data-focus-mode="keyboard"] input:focus-visible'))
        list.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    observer.observe(option);
    return () => {
      observer.disconnect();
      list.style.removeProperty('--collection-option-height');
    };
  }, [narrow, activeView, savedViews.length]);
  // The request is rebuilt from its text. A new query object with equal content starts no new request.
  const requestText = JSON.stringify(toListRequest(definition, query));
  const request = useMemo(() => JSON.parse(requestText) as ListRequest, [requestText]);
  const key = scopedKey(workspace, requestText);
  const cache = useMemo(
    () => createCollectionCache({ source, definition, workspace }),
    [source, definition, workspace],
  );
  useEffect(() => () => cache.dispose(), [cache]);
  useEffect(() => {
    const reload = (deleted?: readonly string[]) => {
      if (!deleted) cache.refresh();
    };
    recordChanges.add(reload);
    return () => {
      recordChanges.delete(reload);
    };
  }, [cache]);
  const subscribe = useCallback(
    (listener: () => void) => (waiting ? () => undefined : cache.subscribe(key, request, listener)),
    [cache, key, request, waiting],
  );
  const snapshot = useCallback(
    () => (waiting ? undefined : cache.snapshot(key)),
    [cache, key, waiting],
  );
  const current = useSyncExternalStore(subscribe, snapshot, () => undefined);
  const summaryRequest = useMemo(
    () =>
      !waiting && (query.view === 'pivot' || query.view === 'report')
        ? toGroupSummaryRequest(definition, query)
        : undefined,
    [definition, query, waiting],
  );
  const summary = useGroupSummary(summarySource, summaryRequest, workspace);
  const [selection, setSelection] = useState<{
    key: string;
    names: string[];
    source: CollectionSource;
    definition: CollectionDefinition;
  }>({
    key: '',
    names: [],
    source,
    definition,
  });
  // The select button opens selection mode. While the mode is off, rows have no checkbox.
  const [selecting, setSelecting] = useState(false);
  // The result of the bulk delete. The text stays visible within the same list scope.
  const [bulkStatus, setBulkStatus] = useState<{ scope: string; text: string }>();
  const focusSelect = useRef(false);
  const { token } = theme.useToken();
  const titleId = useId();
  const contentId = useId();
  const selectId = useId();
  const bulkNoteId = useId();
  const filterPanelId = useId();
  const filterFieldsId = useId();
  const sortFieldsId = useId();
  const page = current?.status === 'ready' ? current.page : undefined;
  // Page buttons stay hidden until the first response arrives. So the button is in its final colour on first paint.
  // No colour transition runs from hidden to shown. Buttons are also shown on an error response so the user can go back.
  // On later loads the buttons stay visible and focus is not lost.
  const [settled, setSettled] = useState(false);
  if (current && !settled) setSettled(true);
  const scope = key + query.view;
  const selected =
    selection.key === scope &&
    selection.source === source &&
    selection.definition === definition &&
    page
      ? selection.names.filter((name) => page.data.some((row) => row.name === name))
      : [];
  useLayoutEffect(() => {
    if (!focusSelect.current) return;
    focusSelect.current = false;
    document.getElementById(selectId)?.focus();
  });
  const remove = source.remove;
  async function deleteSelected(names: readonly string[]) {
    if (!remove) return;
    const signal = new AbortController().signal;
    const failed: string[] = [];
    let denied = false;
    // Records are deleted one by one. The server checks the delete permission for each record itself.
    for (const name of names) {
      try {
        await remove(definition.doctype, name, signal);
      } catch (error) {
        failed.push(name);
        if (error instanceof CollectionError && error.kind === 'unauthorized') denied = true;
      }
    }
    const deleted = names.length - failed.length;
    const parts: string[] = [];
    if (deleted) parts.push(text('collection.bulk.deleted', { count: deleted }));
    if (failed.length)
      parts.push(
        text('collection.bulk.deleteFailed', { count: failed.length, names: failed.join(', ') }),
      );
    if (denied) parts.push(text('collection.bulk.deleteDenied'));
    setBulkStatus({ scope, text: parts.join(' ') });
    setSelection({ key: scope, names: failed, source, definition });
    // If no records remain, the selection bar closes. Focus returns to the select button.
    if (!failed.length) focusSelect.current = true;
    if (deleted) {
      cache.refresh();
      const gone = names.filter((name) => !failed.includes(name));
      recordChanges.forEach((tell) => tell(gone));
    }
  }
  function navigate(next: Partial<CollectionQuery>) {
    const base = next.search ?? query.search;
    setDraft({ base, search: base });
    setParams(writeQuery(params, next));
  }
  function update(patch: Partial<CollectionQuery>) {
    // If the user changes the filter, search or sort by hand, the saved view selection is cleared.
    const custom = ['search', 'sort', 'direction', 'filter', 'value'].some(
      (field) => field in patch,
    );
    // Otherwise the other fields stay as they are. So a view that is not known yet still applies later.
    // A view that is missing or could not be read leaves the address. The page number is not its own.
    const saved = savedViewsStatus === 'loading' ? (savedName ?? '') : query.saved;
    navigate({ ...(custom ? { ...query, saved: '' } : { saved }), page: 1, ...patch });
  }
  async function saveView(label: string) {
    if (!onSaveView) return;
    const { search: s, sort, direction, filter, value } = query;
    const kept = {
      ...(s && { search: s }),
      sort,
      direction,
      ...(filter && value && { filter, value }),
    };
    const known = new Set(savedViews.map((view) => view.id));
    const views = await onSaveView({ label, query: kept });
    // The new view is the one the list did not know. The server may have reset a part of it.
    const saved = views.find((view) => !known.has(view.id) && view.label === label);
    if (!saved) throw new Error('Missing saved view');
    navigate(applySavedView(query, saved));
  }
  const ime = useImeSearch((value) => update({ search: value }));
  const { pathname } = useLocation();
  // `selected` is a new array on every render. Its content is the dependency.
  const selectionKey = selected.join('\n');
  const shareSelection = useMemo(
    () => (selectionKey ? selectionKey.split('\n') : []),
    [selectionKey],
  );
  const shareState = useMemo(
    () =>
      onScreenState && page
        ? listShareState(pathname, definition, query, page, shareSelection)
        : undefined,
    [onScreenState, page, pathname, definition, query, shareSelection],
  );
  useEffect(() => {
    if (shareState) onScreenState?.(shareState);
  }, [shareState, onScreenState]);
  const HeavyView = query.view === 'table' ? undefined : heavyViews[query.view];
  const activeFilter = definition.columns.find((field) => field.fieldname === query.filter);
  const activeFilterValue =
    activeFilter?.choices.find((choice) => choice.value === query.value)?.label ?? query.value;
  const activeTags = [
    ...(query.search
      ? [
          {
            key: 'search',
            label: text('collection.tags.search', { search: query.search }),
            remove: text('collection.tags.removeSearch'),
            patch: { search: '' },
          },
        ]
      : []),
    ...(activeFilter && query.value
      ? [
          {
            key: 'filter',
            label: text('collection.tags.filter', {
              label: activeFilter.label,
              value: activeFilterValue,
            }),
            remove: text('collection.tags.removeFilter', { label: activeFilter.label }),
            patch: { filter: '', value: '' },
          },
        ]
      : []),
  ];
  const filterFields = definition.columns.filter(
    (field) => field.filterable && field.choices.length > 0,
  );
  const showCards = narrow;
  const filtersHidden = narrow && !filterOpen;
  const sortHidden = narrow && !sortOpen;
  return (
    <div
      ref={rootRef}
      className="collection"
      data-row={rowHeight}
      data-layout={narrow ? 'phone' : 'wide'}
      style={collectionVariables(token, mode)}
    >
      <section aria-labelledby={titleId}>
        <header className="collection-header">
          <div>
            <p className="collection-eyebrow">{text('collection.header.eyebrow')}</p>
            <h2 id={titleId}>{title}</h2>
            {definition.sensitivity === 'restricted' && (
              <p>{text('collection.header.restricted')}</p>
            )}
          </div>
        </header>
        <div className="collection-viewbar" data-collection-part="views">
          <fieldset className="collection-saved" onKeyDown={narrow ? moveSavedFocus : undefined}>
            <legend className="collection-sr-only">{text('collection.savedView.legend')}</legend>
            {savedViews.map((view) => (
              <label
                key={view.id}
                ref={view === activeView ? selectedOption : undefined}
                className="collection-saved-option"
              >
                <input
                  type="radio"
                  name={titleId + '-saved'}
                  value={view.id}
                  checked={view === activeView}
                  onChange={() => {
                    const next = applySavedView(query, view);
                    // Leaving the wait gives up the named view, so no view name stays in the address.
                    navigate(waiting && view === allView ? { ...next, saved: '' } : next);
                  }}
                />
                <span>{view.label}</span>
              </label>
            ))}
          </fieldset>
          {onSaveView && savedViewsStatus === 'ready' && <SaveViewForm onSave={saveView} />}
          {savedName && (
            <p role="status" className="collection-saved-status">
              {savedViewMissing &&
                text(
                  savedViewsStatus === 'error'
                    ? 'collection.savedView.failed'
                    : 'collection.savedView.missing',
                )}
            </p>
          )}
          {(!narrow || views.length > 1) && (
            <label className="collection-view-type">
              <span>{text('collection.viewType.label')}</span>
              <Select
                aria-label={text('collection.viewType.label')}
                value={query.view}
                options={collectionViewOptions
                  .filter(
                    (option) =>
                      views.includes(option.value as ViewType) &&
                      // A type without a start field has no calendar.
                      (option.value !== 'calendar' || definition.startField),
                  )
                  .map((option) => ({
                    value: option.value,
                    label: text(`collection.viewType.option.${option.value as ViewType}`),
                  }))}
                onChange={(view: ViewType) => {
                  update({ view, page: query.page });
                }}
              />
            </label>
          )}
          <div
            className="collection-listbar"
            role="group"
            aria-label={text('collection.toolbar.label')}
          >
            {narrow && (
              <Button
                icon={<Funnel aria-hidden />}
                aria-expanded={filterOpen}
                aria-controls={filterPanelId + ' ' + filterFieldsId}
                onClick={() => {
                  setFilterOpen(!filterOpen);
                }}
              >
                {activeTags.length
                  ? text('collection.toolbar.filterCount', { count: activeTags.length })
                  : text('collection.toolbar.filter')}
              </Button>
            )}
            {narrow && (
              <Button
                icon={<SortAscending aria-hidden {...rtlIconProps('SortAscending')} />}
                aria-expanded={sortOpen}
                aria-controls={sortFieldsId}
                onClick={() => {
                  setSortOpen(!sortOpen);
                }}
              >
                {text('collection.toolbar.sort')}
              </Button>
            )}
            {query.view === 'table' && (
              <Button
                id={selectId}
                aria-pressed={selecting}
                aria-describedby={selecting ? bulkNoteId : undefined}
                onClick={() => {
                  // When the mode closes, the selection is cleared too.
                  if (selecting) setSelection({ key: scope, names: [], source, definition });
                  setSelecting(!selecting);
                }}
              >
                {text('collection.toolbar.select')}
              </Button>
            )}
          </div>
          {!viewOpen && <p role="status">{text('collection.viewType.disabled')}</p>}
        </div>
        <div className="collection-filterbar" data-collection-part="filters">
          <div id={filterPanelId} ref={filterPanelRef} hidden={filtersHidden}>
            <div className="collection-applied">
              <p role="status" className="collection-filter-count">
                {activeTags.length
                  ? text('collection.filters.activeCount', { count: activeTags.length })
                  : !waiting && text('collection.filters.none')}
              </p>
              {activeTags.length > 0 && (
                <>
                  <ul aria-label={text('collection.filters.listLabel')} className="collection-tags">
                    {activeTags.map((tag) => (
                      <li key={tag.key} className="collection-tag">
                        <span>{tag.label}</span>
                        <Button
                          aria-label={tag.remove}
                          onClick={() => {
                            update(tag.patch);
                          }}
                        >
                          {text('collection.filters.remove')}
                        </Button>
                      </li>
                    ))}
                  </ul>
                  <Button
                    onClick={() => {
                      update({ search: '', filter: '', value: '' });
                    }}
                  >
                    {text('collection.filters.clear')}
                  </Button>
                </>
              )}
            </div>
            <form
              role="search"
              {...ime.composition}
              className="collection-search"
              onSubmit={(event) => {
                event.preventDefault();
                if (!ime.composing.current) update({ search });
              }}
            >
              <label className="collection-grow">
                <span>{text('collection.search.label')}</span>
                <Input
                  aria-label={text('collection.search.label')}
                  value={search}
                  maxLength={200}
                  onChange={(event) => {
                    setDraft({ base: waiting ? null : query.search, search: event.target.value });
                  }}
                />
              </label>
              <Button htmlType="submit">{text('collection.search.submit')}</Button>
            </form>
          </div>
          <div className="collection-tools" hidden={filtersHidden && sortHidden}>
            <div
              id={sortFieldsId}
              ref={sortFieldsRef}
              className="collection-tool-group"
              role="group"
              aria-label={text('collection.sort.label')}
              hidden={sortHidden}
            >
              <label>
                <span>{text('collection.sort.field')}</span>
                <Select
                  aria-label={text('collection.sort.field')}
                  value={query.sort}
                  options={definition.columns.map((field) => ({
                    value: field.fieldname,
                    label: fieldLabel(field, text),
                  }))}
                  onChange={(sort: string) => {
                    update({ sort });
                  }}
                />
              </label>
              <label>
                <span>{text('collection.sort.direction')}</span>
                <Select
                  aria-label={text('collection.sort.direction')}
                  value={query.direction}
                  options={[
                    { value: 'asc', label: text('collection.sort.asc') },
                    { value: 'desc', label: text('collection.sort.desc') },
                  ]}
                  onChange={(direction: 'asc' | 'desc') => {
                    update({ direction });
                  }}
                />
              </label>
            </div>
            <div
              id={filterFieldsId}
              ref={filterFieldsRef}
              className="collection-tool-group"
              role="group"
              aria-label={text('collection.filters.fieldsLabel')}
              hidden={filtersHidden}
            >
              {filterFields.map((field) => (
                <label key={field.fieldname}>
                  <span>{field.label}</span>
                  <Select
                    aria-label={field.label}
                    value={query.filter === field.fieldname ? query.value : ''}
                    options={[
                      { value: '', label: text('collection.filters.all') },
                      ...field.choices,
                    ]}
                    onChange={(value: string) => {
                      update({ filter: value ? field.fieldname : '', value });
                    }}
                  />
                </label>
              ))}
              {definition.startField &&
                (['from', 'to'] as const).map((key) => (
                  <label key={key}>
                    <span>{text(`collection.range.${key}`)}</span>
                    <Input
                      type="date"
                      aria-label={text(`collection.range.${key}`)}
                      value={query[key] ?? ''}
                      onChange={(event) => {
                        update({ [key]: event.target.value });
                      }}
                    />
                  </label>
                ))}
            </div>
          </div>
        </div>
        <div className="collection-bulk-slot" data-collection-part="bulk">
          {selecting && query.view === 'table' && (
            <BulkActions
              selected={selected}
              noteId={bulkNoteId}
              onClear={() => {
                setSelection({ key: scope, names: [], source, definition });
                document.getElementById(selectId)?.focus();
              }}
              onDelete={remove ? deleteSelected : undefined}
            />
          )}
          {selecting && query.view === 'table' && remove && (
            <p role="status" className="collection-bulk-status">
              {bulkStatus?.scope === scope ? bulkStatus.text : ''}
            </p>
          )}
        </div>
        <div
          id={contentId}
          role="region"
          aria-label={text('collection.content.label')}
          aria-busy={!current}
          data-collection-part="table"
        >
          {!current ? (
            <CollectionState state="loading" />
          ) : current.status !== 'ready' ? (
            <CollectionState
              state={current.status}
              onRetry={() => {
                cache.retry(key);
              }}
            />
          ) : !page?.data.length ? (
            <CollectionState state="empty" />
          ) : (
            <ViewBoundary key={query.view}>
              <Suspense fallback={<CollectionState state="loading" />}>
                {HeavyView ? (
                  <HeavyView definition={definition} rows={page.data} summary={summary} />
                ) : showCards ? (
                  <CardView
                    beside={beside}
                    definition={definition}
                    title={title}
                    rows={page.data}
                    recordHref={recordHref}
                    selecting={selecting}
                    selected={selected}
                    onSelect={(names) => {
                      setSelection({ key: scope, names, source, definition });
                    }}
                  />
                ) : (
                  <TableView
                    definition={definition}
                    title={title}
                    rows={page.data}
                    recordHref={recordHref}
                    selecting={selecting}
                    selected={selected}
                    onSelect={(names) => {
                      setSelection({ key: scope, names, source, definition });
                    }}
                  />
                )}
              </Suspense>
            </ViewBoundary>
          )}
        </div>
        <nav aria-label={text('collection.pagination.label')} className="collection-pagination">
          <p>{text('collection.pagination.current', { page: query.page })}</p>
          <div className="collection-page-actions" hidden={!settled}>
            <Button
              disabled={query.page <= 1}
              onClick={() => {
                update({ page: query.page - 1 });
              }}
            >
              {text('collection.pagination.previous')}
            </Button>
            <Button
              disabled={!page?.hasNextPage}
              onClick={() => {
                update({ page: query.page + 1 });
              }}
            >
              {text('collection.pagination.next')}
            </Button>
          </div>
          <label>
            <span>{text('collection.pagination.size')}</span>
            <Select
              aria-label={text('collection.pagination.size')}
              value={query.size}
              options={[10, 20, 50].map((value) => ({ value, label: String(value) }))}
              onChange={(size: number) => {
                update({ size });
              }}
            />
          </label>
        </nav>
      </section>
    </div>
  );
}
