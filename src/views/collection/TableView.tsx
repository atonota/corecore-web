import { Button, Checkbox } from 'antd';
import { useState } from 'react';
import { RecordSheet } from './RecordSheet';

import { useFormat } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';

import { fieldLabel, useCollectionText } from './messages';
import { displayCell } from './presentation';
import { isNumeric } from './model';
import { RecordLink } from './RecordLink';
import type { ViewProps } from './types';
export function TableView({
  definition,
  title = definition.label,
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
  const [preview, setPreview] = useState<{ name: string; trigger: HTMLElement }>();
  const openRow = rows.find((row) => row.name === preview?.name);
  const text = useCollectionText();
  const format = useFormat();
  const names = useDisplayNames();
  return (
    <div
      className="collection-scroll"
      tabIndex={0}
      role="region"
      aria-label={text('collection.table.scrollLabel')}
    >
      <table className="collection-table" data-view="table">
        <caption className="collection-sr-only">
          {text('collection.table.caption', { label: title })}
        </caption>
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
                {fieldLabel(field, text)}
                {field.sensitivity === 'restricted' && (
                  <span className="collection-sensitive">{text('collection.table.sensitive')}</span>
                )}
              </th>
            ))}
            {recordHref && <th scope="col">{text('collection.action.preview')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} data-selected={selected.includes(row.name)}>
              {selecting && (
                <td className="collection-selection">
                  <Checkbox
                    className="collection-checkbox collection-hit"
                    aria-label={text('collection.row.select', {
                      name: names.record(definition.doctype, row.name),
                    })}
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
                    <RecordLink name={row.name} to={recordHref(row.name)}>
                      {displayCell(row, field, format, text, names.record)}
                    </RecordLink>
                  ) : (
                    displayCell(row, field, format, text, names.record)
                  )}
                </td>
              ))}
              {recordHref && (
                <td>
                  <Button
                    size="small"
                    aria-haspopup="dialog"
                    onClick={(event) =>
                      setPreview({ name: row.name, trigger: event.currentTarget })
                    }
                  >
                    {text('collection.action.preview')}
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {preview && openRow && recordHref && (
        <RecordSheet
          definition={definition}
          row={openRow}
          recordHref={recordHref}
          onClose={(opened) => {
            setPreview(undefined);
            if (!opened) preview.trigger.focus();
          }}
        />
      )}
    </div>
  );
}
