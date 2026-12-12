import { Checkbox } from 'antd';
import { Link } from 'react-router-dom';

import { useRecordOverrides } from '../record/overrides';
import type { CollectionField, CollectionRow } from './types';
import { useFormat } from '@/app/locale';

import { useCollectionText } from './messages';
import { displayCell } from './presentation';
import { isNumeric } from './model';
import type { ViewProps } from './types';
export function TableView({
  definition,
  rows,
  selecting,
  selected,
  onSelect,
  recordHref,
}: ViewProps & {
  /** If selection mode is on, checkboxes appear in the first column. */
  selecting: boolean;
  selected: string[];
  onSelect: (names: string[]) => void;
  /** If given, the record name (`name` column) links to the record. */
  recordHref?: ((name: string) => string) | undefined;
}) {
  const text = useCollectionText();
  const format = useFormat();
  const overrides = useRecordOverrides();
  function renderCell(row: CollectionRow, field: CollectionField) {
    const renderer = overrides.renderer(definition.doctype, 'columns', field.fieldname);
    const children = displayCell(row, field, format);
    return renderer ? renderer({ row, field, children }) : children;
  }
  return (
    <div
      className="collection-scroll"
      tabIndex={0}
      role="region"
      aria-label="Kayıt tablosu yatay kaydırma"
    >
      <table className="collection-table" data-view="table">
        <caption className="collection-sr-only">{definition.label} kayıtları</caption>
        <thead>
          <tr>
            {selecting && (
              <th className="collection-selection">
                <Checkbox
                  className="collection-checkbox collection-hit"
                  aria-label={text('collection.table.selectPage')}
                  checked={rows.length > 0 && selected.length === rows.length}
                  indeterminate={selected.length > 0 && selected.length < rows.length}
                  onChange={(event) => {
                    onSelect(event.target.checked ? rows.map((row) => row.name) : []);
                  }}
                />
              </th>
            )}
            {definition.columns.map((field) => (
              <th
                key={field.fieldname}
                scope="col"
                className={isNumeric(field) ? 'collection-number' : 'collection-text'}
              >
                {field.label}
                {field.sensitivity === 'restricted' && (
                  <span className="collection-sensitive">Hassas alan</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} data-selected={selected.includes(row.name)}>
              {selecting && (
                <td className="collection-selection">
                  <Checkbox
                    className="collection-checkbox collection-hit"
                    aria-label={text('collection.row.select', { name: row.name })}
                    checked={selected.includes(row.name)}
                    onChange={(event) => {
                      onSelect(
                        event.target.checked
                          ? [...selected, row.name]
                          : selected.filter((name) => name !== row.name),
                      );
                    }}
                  />
                </td>
              )}
              {definition.columns.map((field) => (
                <td
                  key={field.fieldname}
                  className={isNumeric(field) ? 'collection-number' : 'collection-text'}
                >
                  {recordHref && field.fieldname === 'name' ? (
                    <Link className="collection-record-link" to={recordHref(row.name)}>
                      {renderCell(row, field)}
                    </Link>
                  ) : (
                    renderCell(row, field)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
