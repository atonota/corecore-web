import { Checkbox } from 'antd';
import { Link } from 'react-router-dom';

import { useRecordOverrides } from '../record/overrides';
import type { CollectionField, CollectionRow } from './types';
import { useFormat } from '@/app/locale';

import { useCollectionText } from './messages';
import { displayCell } from './presentation';
import type { ViewProps } from './types';

/**
 * Phone card row. Each record becomes one card.
 * The first field is shown in bold at the top of the card. The other fields are listed as name and value.
 * The record name sits at the end of the card. If `recordHref` is given, the record name becomes a link.
 */
export function CardView({
  definition,
  rows,
  selecting,
  selected,
  onSelect,
  recordHref,
}: ViewProps & {
  selecting: boolean;
  selected: string[];
  onSelect: (names: string[]) => void;
  recordHref?: ((name: string) => string) | undefined;
}) {
  const format = useFormat();
  const overrides = useRecordOverrides();
  function renderCell(row: CollectionRow, field: CollectionField) {
    const renderer = overrides.renderer(definition.doctype, 'columns', field.fieldname);
    const children = displayCell(row, field, format);
    return renderer ? renderer({ row, field, children }) : children;
  }
  const text = useCollectionText();
  const fields = definition.columns.filter((field) => field.fieldname !== 'name');
  const nameField = definition.columns.find((field) => field.fieldname === 'name');
  const [lead, ...rest] = fields;
  return (
    <ul
      className="collection-cards"
      aria-label={text('collection.cards.label', { label: definition.label })}
    >
      {rows.map((row) => (
        <li
          key={row.name}
          className="collection-card"
          data-selecting={selecting}
          data-selected={selected.includes(row.name)}
        >
          {selecting && (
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
          )}
          <div className="collection-card-body">
            {lead && <strong className="collection-card-lead">{renderCell(row, lead)}</strong>}
            {rest.length > 0 && (
              <dl className="collection-card-fields">
                {rest.map((field) => (
                  <div key={field.fieldname}>
                    <dt>{field.label}</dt>
                    <dd>{renderCell(row, field)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="collection-card-name">
              {recordHref ? (
                <Link className="collection-record-link" to={recordHref(row.name)}>
                  {nameField ? renderCell(row, nameField) : row.name}
                </Link>
              ) : nameField ? (
                renderCell(row, nameField)
              ) : (
                row.name
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
