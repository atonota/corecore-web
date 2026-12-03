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
  useSyncExternalStore,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ErrorInfo, ReactNode, RefObject } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BulkActions } from './BulkActions';
import { useCollectionText } from './messages';
import { CardView } from './CardView';
import { CollectionState } from './CollectionState';
import { TableView } from './TableView';
import {
  collectionPhoneMaxRem,
  collectionVariables,
  collectionViewOptions,
} from './collection-tokens';
import type { CollectionRowHeight } from './collection-tokens';
import { createCollectionCache } from './query-cache';
import { applySavedView, isSavedViewActive, readQuery, toListRequest, writeQuery } from './query';
import { toGroupSummaryRequest } from './summary';
import { useGroupSummary } from './use-group-summary';
import type {
  CollectionDefinition,
  CollectionQuery,
  CollectionSource,
  CollectionSummarySource,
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
};
class ViewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* Errors are presented without raw server or bundler details. */
  }
  override render() {
    return this.state.failed ? (
      <div role="alert">
        <p>Görünüm yüklenemedi.</p>
        <Button
          onClick={() => {
            window.location.reload();
          }}
        >
          Sayfayı yenile
        </Button>
      </div>
    ) : (
      this.props.children
    );
  }
}
/**
 * Koleksiyon kendi genişliği telefon kırılımının altındaysa `true` döner.
 * Ölçü pencereye değil koleksiyon kutusuna bakar. Kök yazı büyüyünce kırılım da büyür.
 * ResizeObserver yoksa (ör. jsdom) geniş düzen kalır.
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
  /**
   * Kayıtlı görünümler. Örnek: "Bekleyenler", "Bu ay" ve "Tümü".
   * Seçilen görünüm adreste `saved` alanında tutulur.
   */
  savedViews?: readonly SavedView[] | undefined;
  /**
   * Tablo satır yüksekliği: `sm` 36, `md` 42, `lg` 48 px. Varsayılan `md`.
   * Dokunmatik ekranda (`any-pointer: coarse`) satır en az `lg` olur.
   */
  rowHeight?: CollectionRowHeight | undefined;
}
export function CollectionView({
  definition,
  source,
  mode = 'dark',
  summarySource,
  enableExperimentalCollectionViews = false,
  recordHref,
  savedViews: givenSavedViews,
  rowHeight = 'md',
}: CollectionViewProps) {
  const text = useCollectionText();
  // Kayıtlı görünüm verilmezse liste yalnız "Tümü" görünümünü sunar.
  // Verilen görünümlerde süzgeçsiz görünüm yoksa "Tümü" başa eklenir. Kişi süzgeçsiz listeye döner.
  const allLabel = text('collection.savedView.all');
  const savedViews = useMemo<readonly SavedView[]>(() => {
    const all: SavedView = { id: 'tumu', label: allLabel, query: {} };
    if (!givenSavedViews) return [all];
    return givenSavedViews.some((view) => Object.keys(view.query).length === 0)
      ? givenSavedViews
      : [all, ...givenSavedViews];
  }, [givenSavedViews, allLabel]);
  const rootRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(rootRef);
  // Telefonda "Süzgeç" ve "Sırala" kendi alanlarını açar. Liste önce kart olarak görünür.
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [layout, setLayout] = useState<'cards' | 'table'>('cards');
  const filterPanelRef = useRef<HTMLDivElement>(null);
  const sortFieldsRef = useRef<HTMLDivElement>(null);
  const filterFieldsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Ekran daralınca odak gizlenecek bir alandaysa o alan açık kalır. Odak ve girdi kaybolmaz.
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
  const query = useMemo(
    () =>
      enableExperimentalCollectionViews
        ? requestedQuery
        : { ...requestedQuery, view: 'table' as const },
    [requestedQuery, enableExperimentalCollectionViews],
  );
  const [draft, setDraft] = useState<{ search: string; base: string }>({
    search: query.search,
    base: query.search,
  });
  const search = draft.base === query.search ? draft.search : query.search;
  const request = useMemo(() => toListRequest(definition, query), [definition, query]);
  const key = JSON.stringify(request);
  const cache = useMemo(() => createCollectionCache({ source, definition }), [source, definition]);
  const subscribe = useCallback(
    (listener: () => void) => cache.subscribe(key, request, listener),
    [cache, key, request],
  );
  const snapshot = useCallback(() => cache.snapshot(key), [cache, key]);
  const current = useSyncExternalStore(subscribe, snapshot, () => undefined);
  const summaryRequest = useMemo(
    () =>
      query.view === 'pivot' || query.view === 'report'
        ? toGroupSummaryRequest(definition, query)
        : undefined,
    [definition, query],
  );
  const summary = useGroupSummary(summarySource, summaryRequest);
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
  // "Seç" düğmesi seçim kipini açar. Kip kapalıyken satırlarda seçim kutusu yoktur.
  const [selecting, setSelecting] = useState(false);
  // Toplu silmenin sonucu. Metin aynı liste kapsamında görünür kalır.
  const [bulkStatus, setBulkStatus] = useState<{ scope: string; text: string }>();
  const focusSelect = useRef(false);
  const { token } = theme.useToken();
  const titleId = useId();
  const contentId = useId();
  const selectId = useId();
  const filterPanelId = useId();
  const filterFieldsId = useId();
  const sortFieldsId = useId();
  const page = current?.status === 'ready' ? current.page : undefined;
  // Sayfa düğmeleri ilk yanıt gelene kadar gizlidir. Böylece düğme ilk çizimde son rengindedir.
  // Kapalıdan açığa renk geçişi koşmaz. Hata yanıtında da düğmeler görünür, kullanıcı geri dönebilir.
  // Sonraki yüklemelerde düğmeler görünür kalır, odak kaybolmaz.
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
    // Kayıtlar sırayla silinir. Sunucu her kayıtta silme yetkisini kendisi denetler.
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
    // Hiç kayıt kalmazsa seçim çubuğu kapanır. Odak "Seç" düğmesine döner.
    if (!failed.length) focusSelect.current = true;
    if (deleted) cache.refresh();
  }
  function navigate(next: CollectionQuery) {
    setDraft({ base: next.search, search: next.search });
    setParams(writeQuery(params, next));
  }
  function update(patch: Partial<CollectionQuery>) {
    // Kullanıcı süzgeci, aramayı ya da sıralamayı elle değiştirirse kayıtlı görünüm seçimi kalkar.
    const custom = ['search', 'sort', 'direction', 'filter', 'value'].some(
      (field) => field in patch,
    );
    navigate({ ...query, page: 1, ...(custom ? { saved: '' } : {}), ...patch });
  }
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
  const showCards = narrow && layout === 'cards';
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
            <p className="collection-eyebrow">Kayıtlar</p>
            <h2 id={titleId}>{definition.label}</h2>
            {definition.sensitivity === 'restricted' && <p>Hassas kayıtlar</p>}
          </div>
        </header>
        <div className="collection-viewbar" data-collection-part="views">
          <fieldset className="collection-saved">
            <legend className="collection-sr-only">{text('collection.savedView.legend')}</legend>
            {savedViews.map((view) => (
              <label key={view.id} className="collection-saved-option">
                <input
                  type="radio"
                  name={titleId + '-saved'}
                  value={view.id}
                  checked={isSavedViewActive(query, view)}
                  onChange={() => {
                    navigate(applySavedView(query, view));
                  }}
                />
                <span>{view.label}</span>
              </label>
            ))}
          </fieldset>
          {(!narrow || enableExperimentalCollectionViews) && (
            <label className="collection-view-type">
              <span>{text('collection.viewType.label')}</span>
              <Select
                aria-label={text('collection.viewType.label')}
                value={query.view}
                options={
                  enableExperimentalCollectionViews
                    ? collectionViewOptions
                    : collectionViewOptions.filter((option) => option.value === 'table')
                }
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
                icon={<SortAscending aria-hidden />}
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
                onClick={() => {
                  // Kip kapanınca seçim de kalkar.
                  if (selecting) setSelection({ key: scope, names: [], source, definition });
                  setSelecting(!selecting);
                }}
              >
                {text('collection.toolbar.select')}
              </Button>
            )}
            {narrow && query.view === 'table' && (
              <Button
                aria-pressed={layout === 'table'}
                onClick={() => {
                  setLayout(layout === 'table' ? 'cards' : 'table');
                }}
              >
                {text('collection.toolbar.table')}
              </Button>
            )}
          </div>
          {!enableExperimentalCollectionViews && requestedQuery.view !== 'table' && (
            <p role="status">{text('collection.viewType.disabled')}</p>
          )}
        </div>
        <div className="collection-filterbar" data-collection-part="filters">
          <div id={filterPanelId} ref={filterPanelRef} hidden={filtersHidden}>
            <div className="collection-applied">
              <p role="status" className="collection-filter-count">
                {activeTags.length
                  ? text('collection.filters.activeCount', { count: activeTags.length })
                  : text('collection.filters.none')}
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
              className="collection-search"
              onSubmit={(event) => {
                event.preventDefault();
                update({ search });
              }}
            >
              <label className="collection-grow">
                <span>{text('collection.search.label')}</span>
                <Input
                  aria-label={text('collection.search.label')}
                  value={search}
                  maxLength={200}
                  onChange={(event) => {
                    setDraft({ base: query.search, search: event.target.value });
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
                    label: field.label,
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
            </div>
          </div>
        </div>
        <div className="collection-bulk-slot" data-collection-part="bulk">
          {selecting && query.view === 'table' && (
            <BulkActions
              selected={selected}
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
                    definition={definition}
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
        <nav aria-label="Kayıt sayfaları" className="collection-pagination">
          <p>{query.page}. sayfa.</p>
          <div className="collection-page-actions" hidden={!settled}>
            <Button
              disabled={query.page <= 1}
              onClick={() => {
                update({ page: query.page - 1 });
              }}
            >
              Önceki sayfa
            </Button>
            <Button
              disabled={!page?.hasNextPage}
              onClick={() => {
                update({ page: query.page + 1 });
              }}
            >
              Sonraki sayfa
            </Button>
          </div>
          <label>
            <span>Sayfadaki kayıt sayısı</span>
            <Select
              aria-label="Sayfadaki kayıt sayısı"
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
