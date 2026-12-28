import { useFormat } from '@/app/locale';
import { useDisplayNames } from '@/shell/display-names';

import { useCollectionText } from '../messages';
import { displayCell } from '../presentation';
import type { ViewProps } from '../types';
export default function TimesheetView({ definition, rows }: ViewProps) {
  const format = useFormat();
  const names = useDisplayNames();
  const text = useCollectionText();
  const field = definition.columns.find((item) => item.fieldname === definition.durationField);
  if (!field) return <p data-view="timesheet">{text('collection.timesheet.missingField')}</p>;
  const values = rows.map((row) => row[field.fieldname]);
  const valid = values.filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0,
  );
  return (
    <section data-view="timesheet">
      <p>{text('collection.timesheet.intro')}</p>
      {valid.length !== rows.length && (
        <p>{text('collection.timesheet.invalid', { count: rows.length - valid.length })}</p>
      )}
      <div
        className="collection-scroll"
        tabIndex={0}
        role="region"
        aria-label={text('collection.timesheet.scrollLabel')}
      >
        <table className="collection-table">
          <caption className="collection-sr-only">{text('collection.timesheet.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{text('collection.views.taskColumn')}</th>
              <th scope="col">{field.label}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <th scope="row">{String(row[definition.titleField] ?? row.name)}</th>
                <td>{displayCell(row, field, format, text, names.doctype)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{text('collection.timesheet.total')}</th>
              <td>{format.number(valid.reduce((total, value) => total + value, 0))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
