import { useId } from 'react';

import { useGenuiStrings } from '../useGenuiStrings';
import type { FieldChange } from '../types';
import { ServerText } from './ServerText';

/** `typed`: the new value is the user's own words, so its language is not known. */
export type ShownChange = FieldChange & { typed?: boolean };

function Value({ typed = false, children }: { typed?: boolean | undefined; children: string }) {
  const text = useGenuiStrings();
  if (!children) return <>{text.changes.empty}</>;
  return typed ? <>{children}</> : <ServerText>{children}</ServerText>;
}

/**
 * Change table of the fixed confirm screen (AX-4, AX-6).
 *
 * Each field name is a header on its own row. The before and after values sit
 * side by side below it. So the table fits at 320 CSS px without scrolling and
 * words are not broken in the middle. Cells link to headers via `headers`.
 */
export function ChangeTable({ changes }: { changes: ShownChange[] }) {
  const text = useGenuiStrings();
  const id = useId();
  const before = `${id}-before`;
  const after = `${id}-after`;
  return (
    <table className="genui-changes" aria-label={text.changes.name}>
      <thead>
        <tr>
          <th scope="col" id={before}>
            {text.changes.before}
          </th>
          <th scope="col" id={after}>
            {text.changes.after}
          </th>
        </tr>
      </thead>
      {changes.map((change, index) => {
        const field = `${id}-f${index}`;
        return (
          <tbody key={change.field}>
            <tr>
              <th scope="colgroup" colSpan={2} id={field} className="genui-change-field">
                <ServerText>{change.field}</ServerText>
              </th>
            </tr>
            <tr>
              <td headers={`${field} ${before}`}>
                <Value>{change.before}</Value>
              </td>
              <td headers={`${field} ${after}`} className="genui-after">
                <Value typed={change.typed}>{change.after}</Value>
              </td>
            </tr>
          </tbody>
        );
      })}
    </table>
  );
}
