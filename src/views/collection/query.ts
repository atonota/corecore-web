import type {
  CollectionDefinition,
  CollectionQuery,
  ListRequest,
  SavedView,
  ViewType,
} from './types';
import { dateValue } from './presentation';
export const viewTypes: readonly ViewType[] = [
  'table',
  'kanban',
  'pivot',
  'report',
  'gantt',
  'timesheet',
  'calendar',
];
/** The address fields a saved view sets. */
const viewFields = ['search', 'sort', 'direction', 'filter', 'value'] as const;
/** `true` if the address names a saved view and sets none of its fields. The query then depends on the view. */
export function namesOnlySavedView(address: URLSearchParams) {
  return Boolean(address.get('saved')) && !viewFields.some((field) => address.has(field));
}
function pageNumber(value: string | null) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= 100000 ? number : 1;
}
/** If the address only names a saved view, the query of that view is read. */
export function readQuery(
  address: URLSearchParams,
  definition: CollectionDefinition,
  savedViews: readonly SavedView[] = [],
): CollectionQuery {
  const saved = savedViews.find((item) => item.id === address.get('saved'));
  const params = saved && namesOnlySavedView(address) ? writeQuery(address, saved.query) : address;
  const view = params.get('view');
  const size = Number(params.get('size'));
  const sort = params.get('sort') ?? 'name';
  const filter = definition.columns.find(
    (field) => field.fieldname === params.get('filter') && field.filterable,
  );
  const value = (params.get('value') ?? '').slice(0, 200);
  const validFilter =
    filter && (!filter.choices.length || filter.choices.some((choice) => choice.value === value));
  const date = (key: 'from' | 'to') => {
    const value = params.get(key) ?? '';
    return definition.startField && dateValue(value) !== undefined ? value : '';
  };
  // The calendar needs a start field. Without one the list falls back to the table.
  const known =
    viewTypes.includes(view as ViewType) && (view !== 'calendar' || definition.startField);
  return {
    view: known ? (view as ViewType) : 'table',
    page: pageNumber(params.get('page')),
    size: [10, 20, 50].includes(size) ? size : 20,
    search: (params.get('search') ?? '').slice(0, 200),
    sort: definition.columns.some((field) => field.fieldname === sort) ? sort : 'name',
    direction: params.get('direction') === 'desc' ? 'desc' : 'asc',
    filter: validFilter ? filter.fieldname : '',
    value: validFilter ? value : '',
    saved: saved?.id ?? '',
    from: date('from'),
    to: date('to'),
  };
}
/** A saved view rebuilds search, filter and sort from scratch. Page size and view type stay. */
export function applySavedView(query: CollectionQuery, view: SavedView): CollectionQuery {
  return {
    ...query,
    search: '',
    sort: 'name',
    direction: 'asc',
    filter: '',
    value: '',
    ...view.query,
    page: 1,
    saved: view.id,
  };
}
/** Writes the given fields. Fields that are not given stay as they are in the address. */
export function writeQuery(previous: URLSearchParams, query: Partial<CollectionQuery>) {
  const params = new URLSearchParams(previous);
  for (const [key, value] of Object.entries(query)) {
    if (value === '') params.delete(key);
    else params.set(key, String(value));
  }
  return params;
}
export function toListRequest(
  definition: CollectionDefinition,
  query: CollectionQuery,
): ListRequest {
  const safe = readQuery(writeQuery(new URLSearchParams(), query), definition);
  const filters: ListRequest['filters'] = [];
  if (safe.search)
    filters.push([
      definition.titleField,
      'like',
      '%' + safe.search.replace(/[\\%_]/g, '\\$&') + '%',
    ]);
  if (safe.filter && safe.value) filters.push([safe.filter, '=', safe.value]);
  if (definition.startField && safe.from) filters.push([definition.startField, '>=', safe.from]);
  if (definition.startField && safe.to) {
    // A Datetime start on the end day is later than midnight. The range covers the whole day.
    const start = definition.columns.find((field) => field.fieldname === definition.startField);
    const end = start?.fieldtype === 'Datetime' ? safe.to + ' 23:59:59' : safe.to;
    filters.push([definition.startField, '<=', end]);
  }
  return {
    doctype: definition.doctype,
    fields: definition.columns.map((field) => field.fieldname),
    filters,
    order_by: safe.sort + ' ' + safe.direction + (safe.sort === 'name' ? '' : ', name asc'),
    limit_start: (safe.page - 1) * safe.size,
    limit_page_length: safe.size,
  };
}
/**
 * Returns the one view shown as selected. Its query always equals the applied query.
 * If more than one view matches, the view named in the address wins, then the first one.
 */
export function activeSavedView(
  query: CollectionQuery,
  views: readonly SavedView[],
): SavedView | undefined {
  const matches = views.filter((view) => {
    const applied = applySavedView(query, view);
    return viewFields.every((field) => applied[field] === query[field]);
  });
  return matches.find((view) => view.id === query.saved) ?? matches[0];
}
