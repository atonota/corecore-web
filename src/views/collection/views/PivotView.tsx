import { useCollectionText } from '../messages';
import { groupCounts, summaryNotice } from '../presentation';
import type { ViewProps } from '../types';
export default function PivotView({ definition, rows, summary }: ViewProps) {
  const text = useCollectionText();
  const field = definition.columns.find((item) => item.fieldname === definition.groupField);
  if (!field) return <p data-view="pivot">{text('collection.views.missingGroupField')}</p>;
  const counts = groupCounts(rows, field, summary, text('collection.cell.empty'));
  const notice = summaryNotice(summary, text);
  return (
    <section data-view="pivot">
      <p>
        {counts.scope === 'all'
          ? text('collection.summary.allScope', { count: counts.total })
          : text('collection.pivot.pageScope')}
      </p>
      {notice && <p role="status">{notice}</p>}
      <div
        className="collection-scroll"
        tabIndex={0}
        role="region"
        aria-label={text('collection.pivot.scrollLabel')}
      >
        <table className="collection-table">
          <caption className="collection-sr-only">
            {text('collection.pivot.caption', { label: field.label })}
          </caption>
          <thead>
            <tr>
              <th scope="col">{field.label}</th>
              <th scope="col">{text('collection.pivot.countColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {counts.groups.map((group) => (
              <tr key={group.key}>
                <th scope="row">{group.label}</th>
                <td>{group.count}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">
                {text(
                  counts.scope === 'all' ? 'collection.pivot.total' : 'collection.pivot.pageTotal',
                )}
              </th>
              <td>{counts.total}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
