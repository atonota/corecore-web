import { useFormat } from '@/app/locale';
import { shortDate } from '@/app/locale/short-date';

import { useCollectionText } from '../messages';
import { dateValue } from '../presentation';
import type { CollectionRow, ViewProps } from '../types';

/**
 * Agenda of the loaded records by start day. The records stay in their own record type.
 * A list of days reads well on a phone and with a screen reader, so there is no month grid.
 */
export default function CalendarView({ definition, rows }: ViewProps) {
  const format = useFormat();
  const text = useCollectionText();
  const field = definition.columns.find((item) => item.fieldname === definition.startField);
  if (!field) return <p data-view="calendar">{text('collection.calendar.missingField')}</p>;
  const days = new Map<string, CollectionRow[]>();
  for (const row of rows) {
    // A Datetime value (`YYYY-MM-DD HH:mm:ss`) belongs to the day of its date part.
    const value = String(row[field.fieldname] ?? '').slice(0, 10);
    if (dateValue(value) === undefined) continue;
    days.set(value, [...(days.get(value) ?? []), row]);
  }
  const sorted = [...days].sort(([a], [b]) => (a < b ? -1 : 1));
  const skipped = rows.length - sorted.reduce((sum, [, items]) => sum + items.length, 0);
  return (
    <section data-view="calendar">
      <p>{text('collection.calendar.intro')}</p>
      {skipped > 0 && <p>{text('collection.calendar.invalid', { count: skipped })}</p>}
      <ol className="collection-agenda" aria-label={text('collection.calendar.label')}>
        {sorted.map(([day, items]) => (
          <li key={day}>
            <h3>{shortDate(format, day)}</h3>
            <ul>
              {items.map((row) => (
                <li key={row.name}>{String(row[definition.titleField] ?? row.name)}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
