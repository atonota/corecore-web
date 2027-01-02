import { Checkbox } from 'antd';
import { type ReactNode, useId, useRef, useState } from 'react';

import { useFormat } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';

import { useCollectionText } from './messages';
import { displayCell } from './presentation';
import { RecordLink } from './RecordLink';
import { RecordSheet } from './RecordSheet';
import type { CollectionRow, ViewProps } from './types';

/**
 * Phone list (CW-P1). On a phone every table row is one list item. There is no sideways scrolling table.
 * The first field is shown in bold at the top of the item. The other fields are listed as name and value.
 * The record name sits at the end of the item. If `recordHref` is given, the record name becomes a link.
 * A tap anywhere on the item, or Enter on its button, opens a bottom sheet with every field of the row.
 */
export function CardView({
  definition,
  title = definition.label,
  rows,
  selecting,
  selected,
  onSelect,
  recordHref,
  beside = false,
  sheetActions,
}: ViewProps & {
  selecting: boolean;
  selected: string[];
  onSelect: (names: string[]) => void;
  recordHref?: ((name: string) => string) | undefined;
  /** Beside an open record the whole item is the record link, and there is no sheet (VIEW-13). */
  beside?: boolean | undefined;
  /** Actions in the bottom sheet of a row, for example approve and send back (CW-P83). */
  sheetActions?: ((row: CollectionRow) => ReactNode) | undefined;
}) {
  const format = useFormat();
  const names = useDisplayNames();
  const text = useCollectionText();
  const fields = definition.columns.filter((field) => field.fieldname !== 'name');
  const [lead, ...rest] = fields;
  const [openName, setOpenName] = useState<string>();
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const openRow = rows.find((row) => row.name === openName);
  const id = useId();
  const leadText = (row: CollectionRow, index: number) => (
    <strong id={id + index} className="collection-card-lead">
      {lead
        ? displayCell(row, lead, format, text, names.record)
        : names.record(definition.doctype, row.name)}
    </strong>
  );
  return (
    <>
      {selecting && (
        <Checkbox
          className="collection-checkbox collection-hit collection-select-page"
          checked={rows.length > 0 && selected.length === rows.length}
          indeterminate={selected.length > 0 && selected.length < rows.length}
          onChange={(event) => {
            onSelect(event.target.checked ? rows.map((row) => row.name) : []);
          }}
        >
          {text('collection.table.selectPage')}
        </Checkbox>
      )}
      <ul
        className="collection-cards"
        data-view="list"
        aria-label={text('collection.cards.label', { label: title })}
      >
        {rows.map((row, index) => (
          <li
            key={row.name}
            className="collection-card"
            data-beside={beside}
            data-selecting={selecting}
            data-selected={selected.includes(row.name)}
          >
            {selecting && (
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
            )}
            <div className="collection-card-body">
              {/* The button's touch layer covers the whole item. The checkbox and the link sit above it.
                  The button has no `collection-hit` class: that layer would make the button its own anchor. */}
              {beside ? (
                leadText(row, index)
              ) : (
                <button
                  type="button"
                  className="collection-card-open"
                  aria-haspopup="dialog"
                  ref={(element) => {
                    if (element) triggers.current.set(row.name, element);
                    else triggers.current.delete(row.name);
                  }}
                  onClick={() => {
                    setOpenName(row.name);
                  }}
                >
                  {leadText(row, index)}
                </button>
              )}
              {rest.length > 0 && (
                <dl className="collection-card-fields">
                  {rest.map((field) => (
                    <div key={field.fieldname}>
                      <dt>{field.label}</dt>
                      <dd>{displayCell(row, field, format, text, names.record)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <p className="collection-card-name">
                {recordHref ? (
                  <RecordLink name={row.name} to={recordHref(row.name)} describedBy={id + index}>
                    {names.record(definition.doctype, row.name)}
                  </RecordLink>
                ) : (
                  names.record(definition.doctype, row.name)
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {openRow && (
        <RecordSheet
          key={openRow.name}
          definition={definition}
          row={openRow}
          recordHref={recordHref}
          actions={sheetActions?.(openRow)}
          onClose={(opened) => {
            const trigger = triggers.current.get(openRow.name);
            setOpenName(undefined);
            // Focus goes back to the row that opened the sheet. An opened record takes it instead.
            if (opened) trigger?.blur();
            else trigger?.focus();
          }}
        />
      )}
    </>
  );
}
