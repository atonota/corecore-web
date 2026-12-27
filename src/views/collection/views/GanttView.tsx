import { useFormat } from '@/app/locale';

import { useCollectionText } from '../messages';
import { dateValue, displayCell } from '../presentation';
import type { ViewProps } from '../types';
export default function GanttView({ definition, rows }: ViewProps) {
  const format = useFormat();
  const text = useCollectionText();
  const startField = definition.columns.find((item) => item.fieldname === definition.startField);
  const endField = definition.columns.find((item) => item.fieldname === definition.endField);
  if (!startField || !endField)
    return <p data-view="gantt">{text('collection.gantt.missingFields')}</p>;
  const valid = rows.flatMap((row) => {
    const start = dateValue(row[startField.fieldname]);
    const end = dateValue(row[endField.fieldname]);
    return start !== undefined && end !== undefined && end >= start ? [{ row, start, end }] : [];
  });
  const min = Math.min(...valid.map((entry) => entry.start));
  const max = Math.max(...valid.map((entry) => entry.end));
  const day = 86400000;
  const range = max - min + day;
  return (
    <section data-view="gantt">
      <p>{text('collection.gantt.intro')}</p>
      {valid.length !== rows.length && (
        <p>{text('collection.gantt.invalid', { count: rows.length - valid.length })}</p>
      )}
      <div
        className="collection-scroll"
        tabIndex={0}
        role="region"
        aria-label={text('collection.gantt.scrollLabel')}
      >
        <table className="collection-table collection-timeline">
          <caption className="collection-sr-only">{text('collection.gantt.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{text('collection.views.taskColumn')}</th>
              <th scope="col">{text('collection.gantt.rangeColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {valid.map(({ row, start, end }) => (
              <tr key={row.name}>
                <th scope="row">{String(row[definition.titleField] ?? row.name)}</th>
                <td>
                  <p>
                    {text('collection.gantt.range', {
                      start: displayCell(row, startField, format, text),
                      end: displayCell(row, endField, format, text),
                    })}
                  </p>
                  <div className="collection-track" aria-hidden="true">
                    <span
                      style={{
                        marginInlineStart: ((start - min) / range) * 100 + '%',
                        width: ((end - start + day) / range) * 100 + '%',
                      }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
