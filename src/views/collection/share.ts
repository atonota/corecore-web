// CW-P41: the list's screen state for a support share. The values are masked here, at the source.
import type { SharedListState } from '@/shell/screen-share/channel';
import { isMaskedField, maskValues } from '@/shell/screen-share/mask';

import type { CollectionDefinition, CollectionPage, CollectionQuery } from './types';

export function listShareState(
  route: string,
  definition: CollectionDefinition,
  query: CollectionQuery,
  page: CollectionPage,
  selected: readonly string[],
): SharedListState {
  const maskFields = definition.supportMaskFields ?? [];
  const nameField = definition.columns.find((field) => field.fieldname === 'name');
  const nameMasked = nameField ? isMaskedField(nameField, maskFields) : false;
  const valueFields = definition.columns.filter((field) => field.fieldname !== 'name');
  const masked = definition.columns
    .filter((field) => isMaskedField(field, maskFields))
    .map((field) => field.fieldname);
  const filterField = definition.columns.find((field) => field.fieldname === query.filter);
  return {
    route,
    doctype: definition.doctype,
    view: query.view,
    filter:
      filterField && query.value
        ? {
            field: filterField.fieldname,
            value: isMaskedField(filterField, maskFields) ? null : query.value,
          }
        : null,
    sort: { field: query.sort, direction: query.direction },
    page: query.page,
    size: query.size,
    selection: nameMasked ? [] : [...selected],
    rows: page.data.map((row) => ({
      name: nameMasked ? null : row.name,
      values: maskValues(row, valueFields, maskFields).values,
    })),
    masked,
  };
}
